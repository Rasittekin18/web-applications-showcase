# Gelişim Takibi & Kişisel Planlayıcı (`planner-app`)

Günlük, haftalık ve yıllık hedeflerin takip edildiği; ruh hali günlüğü, kümülatif gelişim grafikleri, çoklu tema / JSON yedekleme, **Misafir / Yerel Mod** ve **Firebase Auth + Firestore** bulut senkronizasyonu sunan çok sayfalı kişisel gelişim web uygulaması.

- **Canlı Demo:** https://planner-app-chi-three.vercel.app/
- **Detaylı Özellikler & Ekran Görüntüleri:** [`../planner-app-showcase/README.md`](../planner-app-showcase/README.md)

---

## Sayfalar & Modüller

| Dosya | Açıklama |
| :--- | :--- |
| `index.html` | Takvim görünümü, gün puanlama ve kesintisiz seri (Streak) takibi |
| `planner.html` | 3 durumlu günlük görev planlayıcısı ve ertesi güne aktarma |
| `weekly.html` / `yearly.html` | Haftalık ve kategorili yıllık hedef yönetimi |
| `journal.html` | Ruh hali etiketli ve arama destekli kişisel günlük |
| `chart.html` | Dönem filtreli kümülatif gelişim ve tamamlanma grafikleri |
| `settings.html` | Hazır/özel temalar, şifre güncelleme ve JSON dışa/içe aktarma |
| `auth.html` | Firebase giriş, kayıt, şifre sıfırlama ve Misafir Modu |
| `app_common.js` / `firebase_sync.js` | Ortak tema/profil/XSS çekirdeği (`GTK`) ve Firestore senkronizasyonu |

---

## Yerelde Çalıştırma

```bash
python -m http.server 8000
# Tarayıcıdan açın: http://localhost:8000
```
