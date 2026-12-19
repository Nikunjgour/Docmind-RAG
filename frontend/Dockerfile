FROM node:22-alpine AS build
WORKDIR /app
# Vite ko sirf public API origin build ke samay do.
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" && npm run build

# Final image mein sirf static files aur nginx rakho.
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
