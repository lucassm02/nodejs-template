FROM node:26.13.1-slim AS builder

# The node images stopped bundling Yarn v1 as of Node.js 26.
RUN npm install --global yarn@1.22.22 && npm cache clean --force

WORKDIR /home/node/app

COPY package.json yarn.lock ./

RUN yarn install --frozen-lockfile

COPY --chown=node:node . .

RUN yarn build

FROM node:26.13.1-slim
LABEL maintainer="Santos <lucassm02@gmail.com.br>"

ENV TZ=America/Sao_Paulo
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

RUN npm install --global yarn@1.22.22 && npm cache clean --force

WORKDIR /home/node/app

COPY package.json yarn.lock ./
# The yarn cache is never read at runtime. It is cleaned in the same RUN, or it
# would stay in the install layer.
RUN yarn install --frozen-lockfile --production=true && yarn cache clean

COPY --from=builder --chown=node:node /home/node/app/dist ./dist

RUN mkdir -p log && chown -R node:node log

USER node

ENTRYPOINT ["node", "dist/main"]
