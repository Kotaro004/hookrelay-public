# Build from the repo root: docker build -f backend/Dockerfile .
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
RUN npm ci --workspace backend
COPY backend backend
RUN npm -w backend run build
WORKDIR /app/backend
CMD ["node", "dist/index.js"]
