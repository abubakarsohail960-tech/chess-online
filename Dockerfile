FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY client/package.json client/package-lock.json ./client/
COPY server/package.json server/package-lock.json ./server/
RUN npm install

COPY client ./client
COPY server ./server
RUN npm run build

FROM node:20-alpine
WORKDIR /app/server

ENV NODE_ENV=production
ENV PORT=4000

COPY server/package.json server/package-lock.json ./
RUN npm install --omit=dev

COPY server ./ 
COPY --from=build /app/client/dist /app/client/dist

EXPOSE 4000
CMD ["node", "index.js"]
