FROM node:22-bookworm-slim@sha256:c3de60bf2f9dd0ac6370e6117950ff62d6e339527e7472301c9c78a017978392 AS development
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "3000", "--strictPort"]

FROM development AS builder
# Only public browser configuration may enter a Vite bundle.
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_PUBLISHABLE_KEY=""
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_EXT04_FINALIZE_ENABLED=true
ARG VITE_EXT04_BANK_ENABLED=true
ARG VITE_PDF_GRADING_PILOT=true
ENV VITE_EXT04_FINALIZE_ENABLED=$VITE_EXT04_FINALIZE_ENABLED \
    VITE_EXT04_BANK_ENABLED=$VITE_EXT04_BANK_ENABLED \
    VITE_PDF_GRADING_PILOT=$VITE_PDF_GRADING_PILOT
RUN npm run build

FROM nginx:stable-alpine@sha256:970364228b1e4f932abc22d321932816782cca8a20b85a77552a7cfe9acfb3b5 AS runtime
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
