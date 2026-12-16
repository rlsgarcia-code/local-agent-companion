FROM node:22-bookworm-slim
WORKDIR /opt/validator
COPY node_modules/ node_modules/
COPY validate.cjs ./
ENTRYPOINT ["node", "/opt/validator/validate.cjs"]
