# Senja Kart GP — Dusk Kart Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/alfeindumalang/makefun-kart-racer-game-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/alfeindumalang/makefun-kart-racer-game-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Balapan kart 8 pembalap di sirkuit lentera di tepi sawah saat senja. Kamu
adalah **Senja**, melawan tujuh rival — Bara, Laras, Dimas, Sinta, Raka,
Nadia, dan Gilang — selama 3 lap melewati terasering sawah, kolam irigasi,
rumah desa, dan tikungan jepit rambut berlentera. Finish pertama untuk jadi
Juara Senja.

## Fitur

- **Sirkuit spline tertutup** dengan tikungan nyata, kerb merah-putih, garis
  start/finish kotak-kotak, rumput yang memperlambat, dan pagar tanaman
  sebagai batas. Kemajuan dihitung dari posisi di sepanjang trek, jadi
  memotong lewat tengah sawah tidak memberi keuntungan.
- **Grid 8 kart + countdown 3-2-1-GO**, lap counter 3 lap, timer total,
  waktu lap terbaik, posisi live P1–P8 dengan daftar urutan, minimap, dan
  speedometer.
- **Item kotak lentera**: Roket Lentera (boost), Perisai Senja (blokir satu
  serangan), Kulit Pisang (jebakan licin), dan Bintang Senja (kebal +
  cepat + memutar rival). Undian item memihak pembalap belakang, dan AI
  juga memakai itemnya.
- **AI rival** mengikuti racing line, menghindar kart dan kulit pisang,
  mengerem di tikungan tajam, dengan rubber-banding ringan agar balapan
  tetap seru tapi bisa dimenangkan.
- **Drift & asap ban**, bekas skid, partikel boost, lentera berkelip,
  bayangan, confetti juara, layar judul (dengan demo balapan di belakang),
  jeda, dan hasil akhir lengkap dengan trofi.
- **Suara prosedural WebAudio** — mesin mengikuti kecepatan, beep countdown,
  jingle item, dan fanfare finish — tanpa file audio, bisa di-mute (M).
- **Deterministik**: RNG seeded (mulberry32) untuk item, AI, dan dekorasi.
  Font dibundel di repo; tidak ada request jaringan sama sekali.

## Cara main

| Tombol | Aksi |
| --- | --- |
| ↑ / W | Gas |
| ↓ / S | Rem / mundur |
| ← → / A D | Belok (tahan di kecepatan tinggi untuk drift) |
| Shift / Space | Pakai item |
| P | Jeda |
| R | Kembali ke trek |
| M | Suara nyala/mati |

Mouse juga bisa: tahan klik untuk gas, geser ke kiri/kanan untuk belok, dan
semua menu bisa diklik.

## Cara menjalankan

Butuh Node 22+ (tanpa dependensi, tanpa build step):

```sh
node serve.ts        # lalu buka http://localhost:8080
```

atau buka langsung `game/index.html` di browser. Untuk menghasilkan output
entri make.fun (`game/`, `screenshots/`, `dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Parameter URL untuk pengujian: `?seed=N` mengganti seed RNG, `?shot=1..4`
menampilkan adegan screenshot deterministik, `?test=win|lose` menjalankan
balapan otomatis sampai hasil menang/kalah. State live tersedia di
`window.__game`.

## Struktur

- `main.ts` — menyalin `game/` + `screenshots/` ke output dan menulis
  `dossier.json` dengan library vendored make.fun.
- `game/index.html` — halaman + font lokal (`game/assets/dusk-bold.woff2`,
  subset DejaVu Sans Bold).
- `game/src/` — modul ES terpisah per fungsi: `track.js` (spline sirkuit),
  `kart.js` (fisika), `ai.js` (rival), `items.js`, `render.js` (dunia
  pra-render + kart + minimap), `audio.js`, `input.js`, `rng.js`, `main.js`
  (state machine, HUD, layar).
- `screenshots/` — 4 render asli game (cover, balapan, item, finish).
- `serve.ts` — server statis kecil untuk main lokal.

<sub>Entered on [make.fun](https://make.fun/?ref=41dv6w2c&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
