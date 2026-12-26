FROM node:24-alpine

WORKDIR /app

# Cài dependency trước để tận dụng cache layer
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy mã nguồn ứng dụng (index.js, src/, data/, tests/, scripts/)
COPY . .

ENV NODE_ENV=production
ENV PORT=3000
# Server mặc định bind 127.0.0.1; trong container phải bind 0.0.0.0
ENV HOST=0.0.0.0

EXPOSE 3000

# Dữ liệu từ vựng + backup được ghi vào data/<lang>/vocab.json
VOLUME ["/app/data"]

CMD ["node", "index.js"]
