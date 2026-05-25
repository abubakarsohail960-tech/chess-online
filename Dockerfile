FROM node:20-alpine
WORKDIR /app

# Install server dependencies
COPY server/package.json server/package-lock.json ./
RUN npm install --production

# Build client
COPY client/package.json client/package-lock.json ./client/
RUN cd client && npm install
COPY client ./client
RUN cd client && npm run build

# Copy server source
COPY server ./server

WORKDIR /app/server
EXPOSE 4000
CMD ["node", "index.js"]
