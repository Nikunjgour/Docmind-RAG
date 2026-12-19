# Backend aur uski MVC files ko production image mein rakho.
FROM node:22-alpine
WORKDIR /app
# Lockfile se sirf runtime packages install karo.
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --chown=node:node server.js ./
COPY --chown=node:node src ./src
USER node
EXPOSE 4000
# App ready hai ya nahi, local port se pata karo.
HEALTHCHECK --interval=10s --timeout=5s --start-period=120s --retries=6 CMD node -e "require('node:http').get({host:'127.0.0.1',port:process.env.PORT,path:'/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node","server.js"]
