FROM node:20-alpine
WORKDIR /app
COPY spacewar-server/package*.json ./spacewar-server/
RUN cd spacewar-server && npm install --omit=dev
COPY spacewar-server/ ./spacewar-server/
COPY spacewar-client/ ./spacewar-client/
WORKDIR /app/spacewar-server
EXPOSE 3000
CMD ["node", "server.js"]
