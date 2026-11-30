# Struktur Cockpit – Container für den Server (Hetzner per docker compose, alternativ Render)
FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

# Compiler-Werkzeuge für better-sqlite3 (falls keine vorkompilierte Version heruntergeladen werden kann)
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

# Abhängigkeiten
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# Anwendung bauen
COPY . .
RUN npm run build

# Datenbank liegt auf einem dauerhaften Laufwerk (siehe render.yaml)
ENV PORT=3001 \
    DATABASE_PATH=/var/data/crm.sqlite \
    TRUST_PROXY=1 \
    COOKIE_SECURE=true
EXPOSE 3001

CMD ["npm", "start"]
