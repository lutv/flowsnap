# 📸 FlowSnap

**Hybrid UI Action Recorder & Intelligent SOP Studio**  
*Open-source, 100% lokal, privasi aman, gratis tanpa batas dokumen.*

FlowSnap adalah alternatif mandiri lokal untuk alat dokumentasi alur kerja seperti Scribe dan Tango. Berjalan sepenuhnya di komputer lokal dengan dua mode perekaman:
- **Browser Extension (Chrome / Edge Manifest V3)** untuk merekam workflow harian langsung di browser utama Anda (tetap login SSO, 2FA, cookies, dan VPN).
- **Playwright & MCP Worker** untuk perekaman headless otonom oleh AI Coding Agent (`flowsnap-mcp`) maupun automasi CI/CD.

---

## 🖼️ Tampilan Produk

| Recorder (Live Stream) | Library & Export |
| :---: | :---: |
| ![Recorder](docs/screenshots/01-recorder.png) | ![Library](docs/screenshots/02-library.png) |

| Step Editor | Visual Blur / Redaction Editor |
| :---: | :---: |
| ![Step Editor](docs/screenshots/03-step-editor.png) | ![Redaction Canvas](docs/screenshots/04-redaction-canvas.png) |

| SOP Viewer (Hasil Akhir) | Config, Profile & AI |
| :---: | :---: |
| ![SOP Viewer](docs/screenshots/05-sop-viewer.png) | ![Config](docs/screenshots/06-config.png) |

> Screenshot dihasilkan otomatis dari demo rekaman lokal (`npm run screenshots`). Field sensitif seperti API token ter-blur otomatis sebelum capture.

---

## ✨ Fitur Unggulan

1. **Chrome / Edge Browser Extension (Manifest V3)**:
   - Rekam langsung di tab browser utama tanpa membuka instance Chromium baru.
   - Shadow DOM Floating HUD (`Pause/Resume`, `Snap F8`, `Result ON/OFF`, `Redact`, `Stop`), dukungan multi-tab & `iframe`, serta auto-redaction field sensitif sebelum screenshot diambil.
2. **Dual-Capture Otomatis (Aksi + Hasil) & Raw Frame Preservation**:
   - **Action**: Menyorot elemen target dengan border merah neon + badge bernomor via `Sharp` SVG overlay.
   - **Result**: Menangkap kondisi layar setelah aksi diproses.
   - File mentah (`raw_step_*.png`) ikut disimpan agar langkah bisa diurutkan ulang atau di-blur ulang secara non-destruktif.
3. **Studio Dashboard & Step Editor (`React + Vite + Tauri v2`)**:
   - Live stream real-time via **Server-Sent Events (`SSE`)**.
   - **Step Editor**: Hapus langkah salah klik, ubah urutan (drag-and-drop / tombol naik-turun), edit judul, deskripsi, & validasi per langkah.
   - **Visual Blur / Redaction Canvas**: Gambar kotak blur tambahan langsung di atas screenshot untuk menyamarkan PII, email, nominal, atau token sebelum di-export.
   - **Profile CRUD & AI Settings UI**: Kelola profil instance dan konfigurasi Gemini / OpenAI / Ollama langsung dari Studio.
4. **Portable Exporters**:
   - **Single-File HTML**: Seluruh gambar di-embed sebagai WebP/PNG base64 sehingga link/file tetap utuh saat dikirim via Slack atau email.
   - **Native PDF**: Render langsung ke PDF A4 via headless Playwright.
   - **ZIP Archive** & **Markdown (`GUIDE.md`)**.
5. **AI Multimodal SOP Synthesizer & Built-in MCP Server**:
   - Terintegrasi dengan **Google Gemini**, **OpenAI**, **Ollama (Lokal & Offline)**, serta fallback heuristik offline.
   - Dilengkapi **MCP Server (`flowsnap-mcp`)** dan **Agent Skill** untuk Antigravity, Claude Desktop, Cursor, dan Windsurf.

---

## 🚀 Panduan Memulai (Quick Start)

### 1. Instalasi Dependensi & Pengujian
```bash
git clone https://github.com/lutv/flowsnap.git
cd flowsnap
npm install
npm --prefix ui install

npm run test:unit
npm run test:all
```

### 2. Jalankan FlowSnap Studio & Engine Server
```bash
./bin/flowsnap.mjs server
# Buka http://127.0.0.1:3456 atau jalankan aplikasi desktop Tauri:
npm run desktop:dev
```

### 3. Pasang Chrome / Edge Extension (Manifest V3)
1. Buka `chrome://extensions` (atau `edge://extensions`).
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked** dan pilih folder [`extension/`](extension/manifest.json).
4. Klik ikon **FlowSnap** di toolbar, pastikan status `ENGINE: ONLINE`, lalu klik **MULAI REKAM**.

### 4. Mode CLI & Playwright (Opsional / AI Agent)
```bash
./bin/flowsnap.mjs start --url https://staging.example.com --out ./recordings/setup-stage --title "SOP Setup Stage"
```

---

## 🤖 Integrasi AI Agents (MCP Server & Skill)

```bash
npm run setup-agent
```

Tools MCP yang tersedia:
- `flowsnap_record_automated`: Perekaman UI headless otomatis dari daftar aksi JSON.
- `flowsnap_generate_sop`: Re-generate `GUIDE.md` & `index.html`.
- `flowsnap_ai_enhance`: Sintesis langkah rekaman menjadi SOP formal via AI.
- `flowsnap_list_profiles`, `flowsnap_get_profile`, `flowsnap_set_profile`.
- `flowsnap_validate`: Pre-flight diagnostik Playwright & browser.

---

## 🗺️ Status Arsitektur

- [x] **CLI Core Engine & Multi-Agent MCP (`flowsnap-mcp`)**
- [x] **Native Desktop App via Tauri v2 + Rust**
- [x] **Chrome / Edge Manifest V3 Extension (`extension/`)**
- [x] **Modular Studio Step Editor, Visual Blur Canvas & SSE Stream (`ui/`)**
- [x] **Portable Exporters (Single-File HTML, Native PDF, ZIP, Markdown)**

---

## 📄 Lisensi
MIT License.
