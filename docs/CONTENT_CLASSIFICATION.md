
# Suggestions

The stateless classifier considers source defaults, active taxonomy labels, weighted keyword matches by priority and language, and TF-IDF cosine similarity across title, excerpt, content and tags. The score describes its matching method and is not a probability. The default review threshold is 0.55. Every draft requires human approval regardless of score. Manage and test rules under /data/classification-rules. Subcategory assignments must agree with the selected parent. No final model is trained.

Exact checks use provenance keys, CMS source references and content hashes. Title and URL collisions and cosine matches above 0.85 among the latest 150 CMS candidates require review. This bounded search cannot certify uniqueness across unrelated wording or the entire corpus.
