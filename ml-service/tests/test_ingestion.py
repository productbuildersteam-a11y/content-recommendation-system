import unittest,io,zipfile,base64
from app.api.ingestion import File, Batch, read_file, predict, normalize,check
from fastapi import HTTPException

def read(n,b,**opts):
    return read_file(File(name=n,data=base64.b64encode(b).decode(),**opts))

class Intake(unittest.TestCase):
    def test_csv(self):
        p=read("a.csv",b"Title;Body\nOne;A\nTwo;B",limit=1)
        self.assertEqual(p["rows"],[dict(Title="One",Body="A")])
        self.assertTrue(p["truncated"])
    def test_json(self):
        for ext in ["json","jsonl"]:
            self.assertEqual(read("a."+ext,b'{"title":"X"}')["rows"][0]["title"],"X")
    def test_workbook(self):
        from openpyxl import Workbook
        book=Workbook()
        sheet=book.create_sheet("selected")
        sheet.append(["title","content"]);sheet.append(["real","=2+2"])
        b=io.BytesIO();book.save(b)
        self.assertEqual(read("a.xlsx",b.getvalue(),sheet="selected")["rows"][0]["content"],None)
    def test_bad(self):
        for name,b in [('a.csv',b'broken'),('a.json',b'{}x'),('a.exe',b'MZ'),('a.txt',b'z'*5000001)]:
            with self.assertRaises(ValueError):read(name,b)
    def test_archive(self):
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:z.writestr('../a.csv','A,B\n1,2')
        with self.assertRaises(ValueError):read('a.csv',b.getvalue(),archive=True)
    def test_feeds(self):
        for xml in [b'<rss><channel><item><title>News</title></item></channel></rss>',b'<feed xmlns="urn:atom"><entry><title>News</title></entry></feed>']:
            self.assertEqual(read("feed.xml",xml)["rows"][0]["title"],"News")
        with self.assertRaises(ValueError):read("feed.xml",b'<!DOCTYPE rss [<!ENTITY xx SYSTEM "file:///blocked">]><rss>&xx;</rss>')
    def test_cleanup(self):
        r=normalize(dict(title="  Test ",content="<script>bad</script> Good ",published_at="2024-01-01"))
        self.assertEqual(r["record"]["content"],"Good")
        self.assertTrue(r["record"]["published_at"].startswith('2024-01-01'))
        self.assertTrue(normalize(dict(published_at="n/a"))["errors"])
    def test_classifier(self):
        r=predict(Batch(rows=[dict(title="Banking"),dict(title="Unrelated")],taxonomy={"category":[dict(name="Finance",id=1)]},rules=[dict(keyword="Banking",category_id=1,weight=.8,match_type="word")]))
        self.assertEqual(r[0]["ids"]["category_ids"],[1])
        self.assertTrue(r[1]["review"])
    def test_auth(self):
        with self.assertRaises(HTTPException):check("bad")
