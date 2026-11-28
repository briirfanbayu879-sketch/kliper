# AI-CLIP SmartScan — Playback/Export Fix

Base project: AI-CLIP SmartScan GitHub Pages.

## Perubahan utama
- Smart Scan tetap memakai implementasi dari versi sebelumnya; algoritma scan tidak dibongkar.
- Preview Clip Studio kembali memakai HTML5 `<video>` native agar Play/Pause, seek, dan audio ditangani browser secara langsung.
- Preview otomatis diarahkan ke timestamp momen terpilih dan berhenti di akhir momen.
- Export 9:16 tetap memakai canvas untuk layout gameplay + facecam, tetapi audio diambil langsung dari `HTMLVideoElement.captureStream()` lalu digabung dengan video canvas.
- Tidak lagi memakai jalur `AudioContext` sebagai sumber audio export.
- Download baru diaktifkan setelah MediaRecorder benar-benar selesai.
- Output tetap WebM dan maksimal 120 detik sesuai durasi otomatis hasil Smart Scan.

## Catatan
Gunakan Chrome/Edge versi terbaru untuk dukungan `HTMLVideoElement.captureStream()` + `MediaRecorder`.
