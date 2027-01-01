# 🚗 MyCarVerse

### Your Car. Your Roads. Your Driving World.

<p align="center">
  **An immersive 3D personal car driving simulator built for exploring roads, experiencing realistic driving, and bringing your own car into the game.**
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Web-blue?style=for-the-badge" alt="Web Platform" />
  <img src="https://img.shields.io/badge/3D-Three.js-black?style=for-the-badge" alt="Three.js" />
  <img src="https://img.shields.io/badge/Physics-Rapier-orange?style=for-the-badge" alt="Rapier" />
  <img src="https://img.shields.io/badge/AI-3D%20Model%20Generation-purple?style=for-the-badge" alt="AI 3D Generation" />
</p>

---
## 🎬 Game Demo

<p align="center">
  <a href="demo_video">
    <img
      src="https://img.shields.io/badge/▶_WATCH_MY_CARVERSE_DEMO-00C853?style=for-the-badge"
      alt="Watch MyCarVerse Demo"
      height="55"
    />
  </a>
</p>

> **📢 Demo Video Notice**
>
> Apologies, the demo video is currently large in size, so GitHub may not display it directly. I’ll upload an optimised version soon.
>
> If you would like to watch the demo urgently, please contact me at **[mohamedfirose2312@gmail.com](mailto:mohamedfirose2312@gmail.com)**. I’ll be happy to share the video with you directly.

---
---

## 🌍 About the Project

**MyCarVerse** is a browser-based 3D driving simulator developed using Three.js and Rapier physics.

The project brings together personal-car customisation, immersive driving environments, vehicle handling, and different driving experiences in one platform.

Users can explore available vehicles, select routes, experience different driving modes, and use a personal-car photo workflow to prepare a custom vehicle model.

The simulator includes a default procedural SUV with an unbranded exterior for the standard driving experience.

## ✨ Key Features

### 🚘 Driving Experience
- Interactive browser-based 3D driving.
- Preset vehicles and a vehicle garage.
- Vehicle handling powered by Rapier physics.
- Driving controls and an in-game HUD.
- Different driving modes and camera experiences.

### 🛣️ Driving Environments
- City and road environments.
- Highway driving.
- Hill and off-road experiences.
- Available routes include circular driving layouts.

### 📸 Personal Car Workflow
- Select and save personal-car reference photos locally.
- Prepare a custom vehicle exterior using an AI 3D-generation workflow.
- Store generated GLB models locally.
- Use the generated exterior in the driving simulator once it has been saved.

### ⚙️ Game Configuration
- Vehicle and route catalog.
- Gameplay tuning controls.
- Local settings and vehicle-save information.
- Development preview tools.

---

## 🤖 AI-Powered 3D Vehicle Generation

The personal-car workflow can send one selected exterior image to a **self-hosted Hunyuan3D-2.1
HTTP API**. The returned GLB is saved locally and used as the car's exterior. The API is not a
Hugging Face cloud endpoint: you must separately run the Hunyuan server on compatible GPU hardware.

The released API accepts one image per generation. Other uploaded views are kept locally; they
aren't combined as multi-view inputs. Generated cars are approximations and may not reproduce
exact color, badges, number plates, interior, wheels, or mechanical details. The game continues to
use category-based physics and its procedural cockpit.

See Tencent's [Hunyuan3D-2.1 API setup guide](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1/blob/main/API_DOCUMENTATION.md)
for server installation and key setup. Keep the API key on the server or in the ignored local
`.env`; never put a key in a `VITE_` variable or commit it.

---

## 🧰 Technology Stack

| Technology | Purpose |
|---|---|
| Three.js | 3D rendering and visualisation |
| Rapier | Physics simulation |
| TypeScript | Application development |
| Vite | Development server and build |
| HTML & CSS | User interface and styling |
| Node.js & npm | Development environment |
| Hunyuan3D-2.1 | Optional self-hosted image-to-3D API |
| GLB | 3D model format |

---

## 🚀 Run Locally

### Prerequisites

- Node.js 20.19+ (or 22.12+) and npm.
- Git.
- Git LFS for the demo video (install once with `git lfs install`).

Python and a GPU are **not** required to run the driving game. They are needed only if you set up
your own Hunyuan3D-2.1 generation server.

### 1. Clone the repository (PowerShell)

```powershell
git lfs install
git clone https://github.com/firose-git/mycarverse.git
Set-Location mycarverse
```

### 2. Install dependencies

This project pins pnpm in `package.json`. Use Corepack to install dependencies with that pinned
version:

```powershell
corepack pnpm install
```

If Corepack is unavailable, install the same pnpm version with `npm install --global pnpm@10.18.0`,
then run `pnpm install`.

### 3. Start the game

```powershell
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Stop the server with `Ctrl+C`.

No `.env` file is needed for normal gameplay. To enable personal-car generation, first start a
compatible Hunyuan3D-2.1 server on a GPU machine. Then create your local `.env` from `.env.example`
and configure the server URL/key there. `.env` is ignored by Git; do not share or commit its key.

### Run checks or build

```powershell
npm run typecheck
npm test
npm run build
npm run smoke
```

---

## 🧪 Development Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run typecheck` | Run TypeScript checks |
| `npm test` | Run unit tests |
| `npm run build` | Build the production application and run bundle-size checks |
| `npm run smoke` | Run browser smoke tests and capture screenshots |

---

## 📁 Project Structure

```text
mycarverse/
│
├── public/
│   └── fonts/
│
├── src/
│   ├── engine/
│   │   ├── hunyuan-client.ts
│   │   ├── personal-car-photos.ts
│   │   └── save.ts
│   │
│   ├── game/
│   │   ├── vehicle.ts
│   │   ├── game.ts
│   │   ├── catalog.ts
│   │   └── tuning.ts
│   │
│   ├── ui/
│   └── styles/
│       └── main.css
│
├── tests/
├── scripts/
│   ├── smoke.mjs
│   └── manus-tuning/
│
├── shots/
├── assets/
├── model/
│
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── vite.config.ts
└── README.md
```

*The structure above describes the main areas of the project. Keep the actual repository structure and existing filenames in sync with the code.*

---

## 🔐 Security & Privacy

- Keep API tokens and credentials in server-side environment variables.
- Never commit `.env` files.
- Avoid exposing private API credentials in browser requests.
- Store personal reference photos and generated models locally where supported.
- Send only the selected image needed for AI generation.
- Do not treat client-side flags as server-side security controls.

---

## 📌 Project Status

The browser driving game and local personal-car workflow are implemented. The personal-car
generation flow requires a separately installed and running Hunyuan3D-2.1 GPU server; without it,
the app cannot perform live image generation.

| Component | Status |
|---|---|
| 3D driving simulator | Developed |
| Vehicle system | Developed |
| Routes and driving environments | Developed |
| Garage and personal-car workflow | Developed |
| Local photo and GLB storage workflow | Developed |
| Gameplay tuning | Developed |
| Hunyuan3D-2.1 generation | Self-hosted API integration; requires external GPU server |

---

## 🙌 Credits

**Libraries**
- [Three.js](https://threejs.org/) — MIT License
- [Rapier](https://rapier.rs/) — Apache-2.0 License

**Fonts**
- ManusCC0 — CC0 1.0
- ManusCC0 Sans CJK SC — CC0 1.0

See `public/fonts/ManusCC0-LICENSE.txt` for font licensing information.

---

## 👨‍💻 Developer

**Mohamed Firose**

Python Full Stack Developer | AI Engineer | Technology Enthusiast

📧 Email: [mohamedfirose2312@gmail.com](mailto:mohamedfirose2312@gmail.com)

💼 LinkedIn: [Mohamed Firose](https://www.linkedin.com/in/md-firose-311518267/)

🐙 GitHub: [firose-git](https://github.com/firose-git)

---

<p align="center">
  **Built with passion by Mohamed Firose ❤️**
  
  *Your Car. Your Roads. Your Driving World.*
</p>
