FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY dist ./dist
COPY LICENSE README.md server.json glama.json ./
ENTRYPOINT ["node", "dist/index.js"]
