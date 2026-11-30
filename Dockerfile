# Struktur Cockpit – Container für Hosting (z. B. Render, Region Frankfurt)
FROM node:22-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

# Abhängigkeiten (inkl. Build-Werkzeuge; better-sqlite3 nutzt vorkompilierte Binärdateien)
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
