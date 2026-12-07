FROM node:22-bookworm-slim
WORKDIR /srv/dichung
COPY package*.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/mobile/package.json apps/mobile/package.json
RUN npm ci --workspace @di-chung/server --include=dev --no-audit --no-fund && npm cache clean --force
COPY apps/server/src apps/server/src
COPY apps/server/migrations apps/server/migrations
COPY apps/server/tsconfig.json apps/server/tsconfig.json
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000 AUTH_PROVIDER=firebase FIRESTORE_DOMAINS=catalogue,core ALLOW_DEMO=false SEED_DEMO=false PGLITE_DATA_DIR=:memory:
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=6s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health',{signal:AbortSignal.timeout(4500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm","run","start","--workspace","@di-chung/server"]
