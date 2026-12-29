# AGRIVISION — Plant Disease Detection

AGRIVISION is a React and TypeScript application for exploring plant-leaf disease diagnosis across 38 PlantVillage classes. Users can upload a leaf image, review a structured prediction and care guidance, inspect the class catalogue, and view locally saved scan history.

> **Important:** The current live prediction route in `server.ts` uses the Google Gemini API. It is not currently running a locally trained Swin Transformer model. The Swin Transformer training and evaluation material shown in the Model section is reference information from the project specification and should not be interpreted as a live model benchmark.

## Features

- Leaf image upload for JPEG, PNG, and WebP files.
- Structured diagnosis with a predicted class, confidence, and top candidate classes.
- Severity, causes, remedies, precautions, and seasonal-care guidance.
- Attention-region overlays presented as explainability-style visual aids. These are model-generated regions, not independently validated medical or scientific explanations.
- PlantVillage class catalogue.
- Browser-local scan history.
- Responsive React interface.

## Technology

- React 19 and TypeScript
- Vite 8
- Tailwind CSS 4
- Express
- Google Gemini API
- Lucide React

## Requirements

- Node.js compatible with the installed Vite version
- npm
- A Google Gemini API key for live image analysis

## Run locally

1. Clone the repository:

   ```bash
   git clone https://github.com/parakandlabharath/parakandlabharath-Agrivision-Plant-Disease-Detection.git
   cd parakandlabharath-Agrivision-Plant-Disease-Detection
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a local environment file named `.env` and add your key:

   ```env
   GEMINI_API_KEY=your_gemini_api_key
   ```

   Keep the key private. Do not commit `.env` or paste API keys into public issues.

4. Start the application:

   ```bash
   npm run dev
   ```

5. Open the local URL printed in the terminal (the Express server defaults to port 3000).

## API routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Reports server and model-key availability |
| GET | `/api/classes` | Returns the supported class list |
| POST | `/api/predict` | Accepts an image payload and requests a structured diagnosis |

The prediction endpoint expects JSON containing `imageBase64`, `mimeType`, and optional file metadata such as `fileName`, `imageWidth`, and `imageHeight`.

## Build

```bash
npm run build
```

The production build is written to `dist/`. The Express server serves that directory when `NODE_ENV=production` and the build exists.

## Deployment notes

This project includes both a Vite frontend and an Express API server. A static-only deployment of the Vite `dist/` folder will not provide the `/api/predict` endpoint. Deploy the Express server on a Node.js-capable host and configure `GEMINI_API_KEY` as a server-side environment variable. Confirm the host's routing and start-command requirements before deploying.

## Project structure

```text
.
├── src/
│   ├── components/
│   ├── data/
│   ├── types/
│   ├── utils/
│   ├── assets/
│   ├── App.tsx
│   └── main.tsx
├── server.ts
├── index.html
├── package.json
└── vite.config.ts
```

## Responsible use

AGRIVISION is an educational decision-support project, not a substitute for laboratory testing or advice from a qualified agricultural specialist. Image-based predictions can be incorrect. Confirm serious or spreading crop problems with a local agricultural expert before applying treatments.

## Author

**Parakandla Bharath Kumar**

- GitHub: [@parakandlabharath](https://github.com/parakandlabharath)
- LinkedIn: [Bharath Kumar](https://www.linkedin.com/in/bharath-kumar-181316296/)
