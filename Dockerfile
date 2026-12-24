FROM node:26-alpine AS build
WORKDIR /build
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY index.html ./
COPY src ./src
RUN npm run build

FROM python:3.15.3-alpine
WORKDIR /app
COPY --from=build /build/dist ./dist
COPY backend/server.py ./server.py
COPY backend/serve.py ./serve.py
COPY backend/backup_service.py ./backup_service.py
COPY backend/school.py ./school.py
COPY backend/school_preferences.py ./school_preferences.py
ENV PORT=80 DATA_DIR=/data STATIC_DIR=/app/dist BACKUP_DIR=/backups PYTHONUNBUFFERED=1
VOLUME ["/data", "/backups"]
EXPOSE 80
CMD ["python", "serve.py"]
