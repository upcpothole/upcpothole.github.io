# Pothole Edge Web

Plataforma web para visualizar baches geolocalizados detectados por la Raspberry Pi 5
(`pothole-edge`). El mapa público es de solo lectura; el estado oficial solo lo cambia el
administrador.

- **Sitio público:** https://upcpothole.github.io (GitHub Pages)
- **API:** FastAPI + SQLite WAL en Windows 11, expuesta por Tailscale Funnel (`*.ts.net`)
- **Sin fotos:** solo metadatos, geometría del bbox y GPS.

## Estructura

```text
upcpothole.github.io/
  .github/workflows/deploy-pages.yml   # build + deploy de frontend/dist
  frontend/                            # React + Vite + TypeScript + Tailwind + Leaflet
  backend/                             # FastAPI + SQLAlchemy + SQLite
  README.md
  .gitignore
```

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind 3, Leaflet + react-leaflet 4, react-leaflet-cluster, sql.js |
| Backend | Python 3.13, FastAPI, SQLAlchemy 2, Pydantic v2, SQLite WAL |
| Auth | JWT HS256 (admin único) + `X-API-Key` para ingesta |
| Hash de contraseña | `argon2-cffi` |
| Despliegue | GitHub Pages + Tailscale Funnel |
| Tests | pytest + httpx |

## Reglas del proyecto

1. **No se almacenan ni sirven fotos.** No hay `image_path`, endpoints de imagen ni `uploads/`.
2. **No se importan eventos sin GPS.** Las filas sin `latitude`/`longitude` se omiten.
3. **El público solo lee.** Puede sugerir un estado, nunca cambiarlo.
4. **El estado oficial solo lo cambia el admin.**
5. **El seed demo es solo para desarrollo.**
6. **`bbox_anomaly` marca, nunca descarta.**
7. **No se suben** `.env`, `*.db`, `backups/`, `data/` ni secretos.
8. **Idempotencia** por `event_uuid`.
9. **Retención de sugerencias:** 90 días para las pendientes.
10. **Importación por lotes de 50**, máximo 50 por request.

## Desarrollo local

### Backend

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env   # completar secretos reales
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local   # VITE_API_BASE_URL=http://127.0.0.1:8000
npm run dev
npm run build
```

Rutas:

- Público: `/`
- Admin: `/#/admin` (HashRouter, evita el 404 de GitHub Pages)

## Variables de entorno del backend

Ver `backend/.env.example`. Los valores reales se generan en local y **nunca** se commitean.

| Variable | Uso |
|---|---|
| `DATABASE_URL` | `sqlite:///./data/pothole_web.db` |
| `JWT_SECRET` | Firma de tokens admin (64 bytes urlsafe) |
| `JWT_EXPIRE_HOURS` | Expiración del token (8 h) |
| `ADMIN_USER` | Usuario admin |
| `ADMIN_PASSWORD_HASH` | Hash Argon2id de la contraseña |
| `INGEST_API_KEY` | Key de la RPi (32 bytes urlsafe) |
| `CORS_ORIGINS` | Orígenes permitidos |
| `SUGGESTION_RETENTION_DAYS` | 90 |
| `ENABLE_DEMO_SEED` | `false` en producción |
| `IP_HASH_SALT` | Sal para hashear IPs |
| `RATE_LIMIT_ENABLED` | Rate limiting activo |

## Despliegue

1. Repo público `upcpothole/upcpothole.github.io`.
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables**: `VITE_API_BASE_URL` con la URL de Tailscale Funnel.
4. Push a `main`; el workflow publica `frontend/dist`.
5. Backend: Uvicorn en `127.0.0.1:8000` (solo Funnel lo alcanza) y `CORS_ORIGINS` con
   `https://upcpothole.github.io`.

## Notas

- Se usa `argon2-cffi` en lugar de `passlib[bcrypt]`: `passlib` está sin mantenimiento y
  presenta problemas con `bcrypt>=4.1` en Python 3.13.
- `react-leaflet@4` porque `react-leaflet@5` exige React 19.
- Tailwind 3.4 para mantener `tailwind.config.js`.
- `react-leaflet-cluster@2.1.0` publica CommonJS con doble `default`; `MapPanel` desenvuelve el
  módulo para evitar el error "Element type is invalid" con Vite/Rollup.
- `frontend/public/sql-wasm.wasm` queda listo para el importador `.db` del Paso 4; el mapa público
  no lo carga.
- El tamaño (`size_class`) es **aparente** (relativo al frame), no una medida en centímetros.
