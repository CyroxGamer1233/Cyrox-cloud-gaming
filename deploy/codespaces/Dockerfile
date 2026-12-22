FROM ghcr.io/selkies-project/selkies/desktop:latest
USER root
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends supertuxkart openttd 0ad && rm -rf /var/lib/apt/lists/*
USER ubuntu