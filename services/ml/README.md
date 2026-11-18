# pikzu-ml

Local ML sidecar for the API (`ML_URL=http://127.0.0.1:4100` in `apps/api/.env`). Models run on
this machine and are downloaded once into `./models`; no listing data is sent to any provider.

| Route               | Model                         | Used for                                         |
| ------------------- | ----------------------------- | ------------------------------------------------ |
| `POST /embed/text`  | CLIP ViT-B/32 (text, 512-d)   | semantic search                                  |
| `POST /embed/image` | CLIP ViT-B/32 (vision, 512-d) | search by photo, "more like this"                |
| `POST /transcribe`  | Whisper tiny (multilingual)   | search the words spoken in a clip                |
| `POST /ocr`         | Tesseract (English)           | search the text shown in a clip (labels, brands) |

```
npm install
npm start      # :4100
```

Vectors are stored in Postgres with pgvector (`infra/postgres/Dockerfile`), HNSW cosine indexes.
