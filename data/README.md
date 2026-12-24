# Support Desk · v1

A synthetic English help desk for a fictional online shop. Each line is a JSON object with a customer query and one canonical one-sentence answer. No customer records are included.

| Split | Questions | Purpose |
| --- | ---: | --- |
| train | 96 | Parameter updates |
| validation | 16 | Model and epoch selection |
| test | 32 | Final quality report |
| canary | 16 | Offline release check on additional phrasings |

Each split has equal coverage of tracking, returns, passwords, invoices, cards, cancellations, addresses and live support. Queries are distinct, answers are intentionally repeated. A correct answer here means matching a short scripted policy. Scores do not measure general chatbot ability, safety, or real customer satisfaction.

To change a policy, update the references consistently. Add new, independent phrasings to each split and commit the files. The pipeline rejects empty rows and repeated questions and records file digests in the report and MLflow. Treat the test and canary sets as held out. Rotate them after repeated development cycles.
