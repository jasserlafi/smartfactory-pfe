# Smart Factory Supervision System - Technical Specification

## 🚀 Core Architecture
- **Type**: Full-stack Web Application with Real-Time IoT integration.
- **Paradigm**: Event-driven architecture using WebSockets for sub-second latency.

## 💻 Frontend (Client-Side)
- **Framework**: React 18
- **Language**: TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS (Industrial Design System)
- **Charts**: Recharts
- **Real-Time**: Socket.io-client

## ⚙️ Backend (Server-Side)
- **Runtime**: Node.js (v20+)
- **Language**: TypeScript (tsx)
- **Framework**: Express.js
- **Real-Time Engine**: Socket.io
- **Security**: Firebase Auth

## 🗄️ Data & Persistence
- **Cloud Database**: Google Cloud Firestore
- **Local Database**: PostgreSQL (Optional)
- **Cache Layer**: Server-side In-Memory Map Cache (High Reliability)

## 🤖 AI Analyst (Intelligence Layer)
- **Model**: Local Deterministic QA Agent
- **Features**: Real-time telemetry extraction, diagnostic keyword matching
- **Deployment**: Edge Computing (Local)

## 📡 IoT & Simulation
- **Simulator**: Node.js IoT Simulation Engine
- **Communication**: REST API / MQTT
- **Safety**: Machine safety enforcement (Auto-Stop logic)

## 🛠️ Environment Requirements
- **Node.js**: v20 or higher
- **Persistence**: Firestore project or local Postgres
- **Configuration**: .env managed settings
