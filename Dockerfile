FROM node:22-slim

WORKDIR /app

COPY package.json ./
COPY config ./config
COPY data/theory ./data/theory
COPY data/questions ./data/questions
COPY data/imported_tests ./data/imported_tests
COPY data/pyq_papers ./data/pyq_papers
COPY data/reference ./data/reference
COPY public ./public
COPY scripts ./scripts
COPY src ./src

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3080

EXPOSE 3080

CMD ["node", "src/server.mjs"]
