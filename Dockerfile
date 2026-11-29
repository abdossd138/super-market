# syntax=docker/dockerfile:1
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package specs and install dependencies
COPY package*.json ./
RUN npm ci

# Copy source code and build Vite frontend
COPY . .
RUN npm run build

# Production image
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Copy package specs and install production dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Copy built frontend, server source, and initial database
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/data ./data
COPY --from=builder /app/public ./public

# Expose server port
EXPOSE 3000

# Start server
CMD ["npm", "start"]
