<div align="center">

# 🌱 AGRIVISION
### AI-Assisted Plant Disease Detection

An intelligent web application for plant leaf image analysis, disease information, and explainability-style visualizations.

![Academic Project](https://img.shields.io/badge/Project-Academic%202025--2026-green)
![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-blue)
![Backend](https://img.shields.io/badge/Backend-Node.js%20%2B%20Express-lightgrey)

</div>

---

## Overview

AGRIVISION accepts plant-leaf images and returns a structured diagnostic response, including a predicted PlantVillage class, confidence, alternative predictions, severity assessment, visual attention regions, and crop-care guidance.

## Features in the current source

- React and TypeScript user interface
- Express API server
- Google Gemini API integration for live image analysis
- Catalogue of 38 PlantVillage class identifiers
- Diagnostic history and sample specimen views
- Attention-region overlays and heatmap visualizations

> **Implementation clarification:** The academic report describes a Swin Transformer V2 approach. The current `server.ts` implementation calls the Gemini API for live inference and maps its response to the 38 PlantVillage class identifiers. This README does not claim that Swin Transformer is the live inference engine.

## Technology stack

- React 19, TypeScript, Vite
- Node.js and Express
- Google GenAI SDK
- Tailwind CSS
- Lucide React

## Run locally

**Requirements:** Node.js 20 or later and a Gemini API key.

1. Clone the repository:
   ```bash
   git clone https://github.com/parakandlabharath/parakandlabharath-Agrivision-Plant-Disease-Detection.git
   cd parakandlabharath-Agrivision-Plant-Disease-Detection
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and add your own `GEMINI_API_KEY`.
   ```bash
   cp .env.example .env
   ```
4. Start the app:
   ```bash
   npm run dev
   ```
5. Open the local URL printed in the terminal. The server defaults to port 3000.

Never commit your real `.env` file or API key.

## API routes

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Server and model configuration status |
| GET | `/api/classes` | Returns the supported class list |
| POST | `/api/predict` | Analyzes a supplied leaf image |

The prediction endpoint accepts JPEG, PNG, and WebP image data as a JSON payload.

## Build and type-check

```bash
npm run build
npm run lint
```

## Deployment note

This project uses an Express server for its API routes as well as Vite for the frontend. A static-only Vite deployment is not sufficient; the Express API must also be hosted and routed correctly. Configure `GEMINI_API_KEY` as a server-side environment variable on the hosting platform. Do not expose it through a `VITE_*` variable or commit it to Git.

## Repository structure

```text
.
├── public/
├── src/
│   ├── assets/images/
│   ├── components/
│   ├── data/
│   ├── types/
│   ├── utils/
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── .env.example
├── package.json
├── server.ts
├── tsconfig.json
└── vite.config.ts
```

## Academic project

- **Project:** AGRIVISION — Deep Learning-Based Plant Disease Detection Using Swin Transformer
- **Student:** Parakandla Bharath Kumar
- **Institution:** K K R & K S R Institute of Technology and Sciences
- **Academic year:** 2025–2026

## Security and responsible use

- Keep API keys in environment variables.
- Do not commit `.env`, `.env.local`, or other secret files.
- Treat AI predictions as guidance, not a substitute for confirmation by an agricultural expert.

## Author

**Parakandla Bharath Kumar**  
[GitHub](https://github.com/parakandlabharath) · [LinkedIn](https://www.linkedin.com/in/bharath-kumar-181316296/) · [Portfolio](https://parakandla-bharath-portfolio.vercel.app/)
