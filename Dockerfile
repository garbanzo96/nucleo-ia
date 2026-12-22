FROM node:22-alpine
WORKDIR /app
COPY server.mjs /app/server.mjs
COPY . /srv
RUN rm -f /srv/server.mjs
ENV PORT=8080
ENV ROOT_DIR=/srv
CMD ["node", "/app/server.mjs"]
