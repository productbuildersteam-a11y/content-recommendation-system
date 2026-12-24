"""Bounded readers. Files are supplied as bytes, never paths."""
import base64, csv, hashlib, io, json, re, zipfile, hmac, unicodedata
from pathlib import Path
from itertools import islice
from urllib.parse import urlsplit
from html.parser import HTMLParser
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from defusedxml import ElementTree
from charset_normalizer import from_bytes

def check(x_ingest: str = Header("")):
    key = (Path(__file__).resolve().parents[3]/".env.ingestion").read_text().strip()
    if len(key)<40 or not hmac.compare_digest(key.encode(), x_ingest.encode()):
        raise HTTPException(403,"Internal service only")

router=APIRouter(prefix="/api/v1",dependencies=[Depends(check)])

class File(BaseModel):
    name:str=Field(max_length=255)
    data:str=Field(max_length=7000000)
    sheet:str=""
    limit:int=Field(25,ge=1,le=1000)
    archive:bool=False

def workbook(rows):
    it=iter(rows)
    header=next(row for row in it if any(row))
    names=[str(x or f'column_{i+1}').strip() for i,x in enumerate(header)]
    if len(names)>100 or len(set(names))!=len(names):raise ValueError()
    for row in it:
        if len(row)>len(names):raise ValueError()
        yield dict(zip(names,row))

def feed(b,meta):
    root=ElementTree.fromstring(b)
    for el in root.iter():el.tag=el.tag.split("}")[-1]
    if root.tag not in ("rss","feed","RDF"): raise ValueError()
    meta["title"]=root.findtext(".//title")
    for el in root.iter():
        if el.tag not in ("entry","item"):continue
        yield dict(title=el.findtext("title"),excerpt=el.findtext("summary") or el.findtext("description"),
            source_url=next((x.get("href") or x.text for x in el.findall("link") if x.get("rel","alternate")=="alternate"),None),
            external_id=el.findtext("guid") or el.findtext("id"),author_name=el.findtext("author/name") or el.findtext("creator") or el.findtext("author"),
            published_at=el.findtext("pubDate") or el.findtext("published") or el.findtext("updated"),
            thumbnail_url=next((x.get("url") for x in el if x.tag in ("thumbnail","enclosure")),None))

def read_file(f):
    b=base64.b64decode(f.data,validate=True)
    fmt=f.name.split(".")[-1].lower()
    meta={"checksum":hashlib.sha256(b).hexdigest(),"bytes":len(b)}
    if not b or len(b)>5000000:raise ValueError()
    if f.archive or fmt=="xlsx":
        z=zipfile.ZipFile(io.BytesIO(b))
        if len(z.infolist())>150 or sum(i.file_size for i in z.infolist())>16000000:raise ValueError()
        for i in z.infolist():
            if re.search(r'(^/|\\|:|(^|/)\.\.(/|$)|\.bin$)',i.filename,re.I) or i.file_size>200*max(1,i.compress_size):raise ValueError()
        if f.archive:
            if z.namelist()!=[f.name] or z.getinfo(f.name).file_size>5000000:raise ValueError()
            return read_file(File(**{**f.model_dump(),"archive":False,"data":base64.b64encode(z.read(f.name)).decode()}))
    if fmt=="xlsx":
        import openpyxl
        book=openpyxl.load_workbook(io.BytesIO(b),read_only=True,data_only=True,keep_links=False)
        meta["sheets"]=book.sheetnames
        sheet=book[f.sheet or book.sheetnames[0]]
        if (sheet.max_column or 0)>100:raise ValueError()
        rows=workbook(sheet.values)
    elif fmt=="xls":
        import xlrd
        book=xlrd.open_workbook(file_contents=b,on_demand=True)
        meta["sheets"]=book.sheet_names()
        sheet=book.sheet_by_name(f.sheet or book.sheet_names()[0])
        rows=workbook(sheet.row_values(i) for i in range(sheet.nrows))
    elif fmt=="pdf":
        from pypdf import PdfReader
        doc=PdfReader(io.BytesIO(b),strict=True)
        if doc.is_encrypted or len(doc.pages)>100:raise ValueError()
        rows=({"title":f.name+" p."+str(i+1),"content":text} for i,p in enumerate(doc.pages) if (text:=p.extract_text().strip()))
    elif fmt=="xml":rows=feed(b,meta)
    else:
        try:text=b.decode('utf-8-sig'); meta["encoding"]="utf-8"
        except UnicodeError:
            guess=from_bytes(b).best()
            if not guess:raise ValueError()
            text=str(guess);meta["encoding"]=guess.encoding
        if "\0" in text or b.startswith((b'MZ',b'PK\x03',b'%PDF')):raise ValueError()
        if fmt=="csv":
            try:dialect=csv.Sniffer().sniff(text[:8192],delimiters=",;\t|")
            except csv.Error:raise ValueError("CSV delimiter not found") from None
            meta["delimiter"]=dialect.delimiter
            rows=workbook(csv.reader(io.StringIO(text),dialect,strict=True))
        elif fmt=="jsonl":rows=(json.loads(r) for r in io.StringIO(text) if r.strip() and not r.lstrip().startswith("#"))
        elif fmt=="json":
            obj=json.loads(text)
            rows=next((x for x in obj.values() if isinstance(x,list) and x and isinstance(x[0],dict)),[obj]) if isinstance(obj,dict) else obj
        elif fmt in ("txt","md"):rows=[dict(title=f.name,content=text.strip())]
        else:raise ValueError()
    out=[]; size=0
    for row in islice(rows,f.limit+1):
        if len(out)==f.limit:meta["truncated"]=True;break
        if not isinstance(row,dict) or len(row)>100:raise ValueError()
        line=json.dumps(row,default=str,allow_nan=False)
        size+=len(line)
        if len(line)>80000 or size>4000000:raise ValueError()
        out.append(json.loads(line))
    if not out:raise HTTPException(422,"No readable rows. Scanned PDFs need OCR.")
    columns=list(dict.fromkeys(k for row in out for k in row))
    if len(columns)>100 or any(len(k)>200 for k in columns):raise ValueError()
    return dict(rows=out,columns=columns,missing=sum(r.get(k) in (None,"") for r in out for k in columns),**meta)

@router.post("/data/preview")
def preview(f:File):
    try:return read_file(f)
    except HTTPException:raise
    except Exception:raise HTTPException(422,"Malformed, unsafe or unsupported file, sheet or size") from None

class Batch(BaseModel):
    rows:list[dict]=Field(min_length=1,max_length=50)
    taxonomy:dict={}
    rules:list[dict]=Field(default=[],max_length=500)
    defaults:dict={}
    candidates:list[dict]=Field(default=[],max_length=200)

class Plain(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts=[]
        self.hidden=False
    def handle_starttag(self,t,a):
        if t in ('script','style'):self.hidden=True
    def handle_endtag(self,t):
        if t in ('script','style'):self.hidden=False
    def handle_data(self,d):
        if not self.hidden:self.parts.append(d)

def clean(v):
    parser=Plain()
    parser.feed(str(v if v is not None else ""))
    parser.close()
    return ' '.join(re.sub(r'[\x00-\x08\x0b-\x1f\x7f]',' ',unicodedata.normalize("NFKC",' '.join(parser.parts))).split())

def normalize(row):
    import pandas as pd
    r={k:clean(v) for k,v in row.items()}
    r["content"]=r.get("content") or r.get("plain_text","")
    errors=[]
    if not r.get("title"):errors.append("Missing title")
    if not r["content"] and not r.get("source_url"):errors.append("Empty body and link")
    for k in ("canonical_url","source_url","thumbnail_url"):
        if r.get(k):
            try:
                u=urlsplit(r[k])
                if u.scheme not in ("http","https") or not u.hostname or u.username or u.password or re.search(r'\s',r[k]):raise ValueError()
                r[k]=u._replace(netloc=u.netloc.lower(),fragment="").geturl()
            except ValueError:errors.append("Invalid "+k)
    if r.get("published_at"):
        stamp=pd.to_datetime(r["published_at"],errors="coerce",utc=True)
        if pd.isna(stamp) or not re.search(r"\d{4}",r["published_at"]):errors.append("Invalid date")
        else:r["published_at"]=stamp.isoformat()
    if r.get("language"):r["language"]=r["language"].lower().replace("_","-")
    r["word_count"]=len(r["content"].split())
    r["reading_time"]=(r["word_count"]+199)//200
    r["content_hash"]=hashlib.sha256((r["content"] or r.get("source_url") or "").lower().encode()).hexdigest()
    return dict(record=r,errors=errors)

@router.post("/data/validate")
@router.post("/data/normalize")
def validate(b:Batch):return [normalize(r) for r in b.rows]

@router.get("/classification/status")
def status():return {"method":"keyword + TF-IDF cosine","trained":False}

@router.post("/classification/predict")
@router.post("/classification/batch")
def predict(b:Batch):
    import numpy as np
    from sklearn.feature_extraction.text import TfidfVectorizer
    result=validate(b)
    labels=[(k,x) for k in ("category","subcategory","interest","profession","tag") for x in b.taxonomy.get(k,[])]
    texts=[' '.join(x["record"].get(k,'') for k in ("title","excerpt","content","tags")) for x in result]
    docs=[x["name"]+" "+(x.get("description") or "") for _,x in labels]+[x["text"] for x in b.candidates]
    matrix=TfidfVectorizer(max_features=15000).fit_transform(texts+docs+["placeholder"])
    sim=(matrix[:len(texts)]@matrix[len(texts):-1].T).toarray()
    for i,item in enumerate(result):
        r=item["record"];errors=item["errors"];scores={}; ids={k+"_ids":[] for k in ("category","subcategory","interest","profession","tag")}
        for k,field in (("language","language_code"),("content_type","name")):
            value=r.get(k)
            r[k+"_id"]=next((x["id"] for x in b.taxonomy.get(k,[]) if value.lower() in (x[field].lower(),x["name"].lower())),None) if value else b.defaults.get(k+"_id")
            if not r[k+"_id"]:errors.append("Check "+k)
        def add(k,v,score,method):
            if not v:return
            if v not in ids[k+"_ids"]:ids[k+"_ids"].append(v)
            if k=="category" and score>scores.get(v,{}).get("score",-1):scores[v]=dict(score=round(float(score),4),method=method)
        add("category",b.defaults.get("category_id"),1,"source default")
        for rule in b.rules:
            if rule.get("language_id") and rule["language_id"]!=r["language_id"]:continue
            term=re.escape(rule["keyword"])
            if re.search(r"(?<!\w)"+term+r"(?!\w)" if rule["match_type"]=="word" else term,texts[i],re.I):
                for k in ("category","subcategory","interest"):add(k,rule.get(k+"_id"),rule["weight"],"keyword")
        for n in np.argsort(-sim[i,:len(labels)]):
            k,x=labels[n]
            field={"tag":"tags","interest":"interests","profession":"professions"}.get(k,k)
            explicit=x["name"].lower() in [v.strip().lower() for v in re.split('[,|;]',r.get(field,""))]
            if explicit or (sim[i,n]>=0.32 and len(ids[k+"_ids"])<3):
                add(k,x["id"],1 if explicit else sim[i,n],"label" if explicit else "cosine")
                if k=="subcategory":add("category",x["category_id"],sim[i,n],"subcategory")
        ids["category_ids"].sort(key=lambda v:-scores[v]["score"])
        near=[x["id"] for n,x in enumerate(b.candidates) if sim[i,len(labels)+n]>.85]
        item.update(ids=ids,scores=scores,near=near,review=not scores or max((x["score"] for x in scores.values()),default=0)<b.defaults.get("threshold",.55))
    return result
