# Free image-to-3D API review (2026-12-31)

## Decision

Personal cars use a self-hosted Hunyuan3D-2.1 API at `http://127.0.0.1:8081` (`GET /health`, `POST /send`, `GET /status/{uid}`). The game sends one exterior photo after consent. The bearer key is typed into a password field and kept in memory, or read from `HUNYUAN_API_KEY` in `.env` by the local dev proxy only. Photos and GLB files stay in IndexedDB. There is no cloud API and no claim of an exact match. The notes below record why public hosted generators were not used.

## Candidate: Hugging Face ZeroGPU / Tencent Hunyuan3D

- Official ZeroGPU policy: https://huggingface.co/docs/hub/en/spaces-zerogpu — existing public Spaces are available free; daily quota is 2 minutes unauthenticated and 5 minutes for a free account; quota is per account, queue priority depends on quota. PRO/Team/Enterprise can use paid credits after free quota; the project must not trigger any paid fallback.
- Official Space API instructions: https://huggingface.co/spaces/tencent/Hunyuan3D-2-1.hf.space/agents.md (human-facing canonical Space page: https://huggingface.co/spaces/tencent/Hunyuan3D-2.1). Anonymous API calls fail with a ZeroGPU quota error; every request must use `X-HF-Authorization: Bearer <HF_TOKEN>`; each player's token consumes their own quota.
- Official live Gradio API schema: https://tencent-hunyuan3d-2-1.hf.space/info . Observed endpoints `/shape_generation` and `/generation_all`; inputs include one main `image` plus optional `mv_image_front`, `mv_image_back`, `mv_image_left`, `mv_image_right`, inference steps, guidance, seed, octree resolution, background removal, chunks, and random-seed flag. `/generation_all` returns two File values plus preview HTML/stats/seed; the public Space source identifies the second generated file as textured GLB (`textured_mesh.glb`). Do not assume the optional multiview inputs are honored by every deployed checkpoint.
- Public implementation: https://huggingface.co/spaces/tencent/Hunyuan3D-2.1/raw/main/gradio_app.py . It has asynchronous queued Gradio functions and an output/export stage.
- Browser client is supported by official Gradio JS Client docs: https://gradio.app/docs/js-client . `Client.connect(space, { token })`, `app.predict` / `app.submit`, and `handle_file(File|Blob)`; user tokens should be held only in memory, never persisted in localStorage or bundled.
- HF Privacy Policy: https://huggingface.co/privacy . It treats photos and IP/session data as personal information and describes collection/use/sharing. Do not claim uploads are deleted or private beyond what policy documents.
- Hunyuan3D-2.1 community license: https://huggingface.co/tencent/Hunyuan3D-2.1/raw/main/LICENSE . Territory excludes the EU, UK, and South Korea. It requires prominent provider disclosure and a conspicuous statement that Tencent does not sponsor/endorse the product; all outputs are provided as-is. A public game cannot silently imply global availability.
- Official repository notes: https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 — shape generation uses ~10 GB VRAM; texture generation ~21 GB; both ~29 GB; its released checkpoint takes one reference image per object, and a batch of separate photos is not automatically multiview conditioning.

## Not free APIs

- Meshy official API pricing: https://docs.meshy.ai/en/api/pricing — the API needs Pro or higher and generation is credit-billed; free studio credits are not evidence that API calls are free.
- Tripo official developer API pricing: https://developers.tripo3d.ai/en/pricing — pay-as-you-go/top-up; standard image-to-3D examples start at $0.20–$0.40 per generation depending on model/texture.
- 3D AI Studio official site/pricing: https://www.3daistudio.com/ — API is pay-as-you-go credits; advertised account tiers include paid plans, not a verified unmetered free API.

## Product consequences

A free, practical hosted path exists only as a player-BYO-token opt-in to the shared HF Space; it is quota-limited, external, queue-based, and cannot promise 30 seconds or exact body/paint/interior/plate fidelity. Car photos are sent to HF only after consent; require masking plates/faces/documents before upload, keep the HF token ephemeral, provide local-only play when generation is unavailable, and label the output an AI approximation. No Manus backend or database is needed for a browser-direct prototype, but direct browser calls are not a production-grade secret-sharing integration. A real match requires user-supplied photos and testing with that user's own HF account/token; neither is currently present in this project session.
