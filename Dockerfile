# The Node server (src/entry.node-server.tsx) as an image, for a machine of
# our own; tuxery/deploy runs it. The Cloudflare Worker doesn't use this.
FROM node:26-slim AS build
WORKDIR /app
# The footer shows the commit the image was built from (vite.config.ts reads
# it from git, which the build context doesn't have).
ARG APP_COMMIT=dev
ARG APP_COMMIT_DATE=
ENV APP_COMMIT=$APP_COMMIT APP_COMMIT_DATE=$APP_COMMIT_DATE
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# The image has no corepack: install the pnpm that package.json pins.
RUN npm install -g "$(node -p "require('./package.json').packageManager.split('+')[0]")" \
  && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build.node && pnpm install --frozen-lockfile --prod

FROM node:26-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/package.json ./
USER node
EXPOSE 3000
CMD ["node", "server/entry.node-server.js"]
