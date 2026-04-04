FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

LABEL org.opencontainers.image.title="Arriba UI Engine"
LABEL org.opencontainers.image.description="Linux engine for STAR + Arriba + draw_fusions.R used by Arriba UI"
LABEL org.opencontainers.image.version="2026.03-hg38-v1"

RUN apt-get update && apt-get install -y --no-install-recommends \
    bash \
    ca-certificates \
    coreutils \
    curl \
    gzip \
    gawk \
    make \
    procps \
    python3 \
    r-base \
    r-cran-data.table \
    r-cran-ggplot2 \
    r-cran-gridextra \
    r-cran-optparse \
    samtools \
    unzip \
    zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

ARG STAR_VERSION=2.7.11b
ARG ARRIBA_VERSION=2.4.0

RUN curl -fsSL -o /tmp/star.tar.gz "https://github.com/alexdobin/STAR/archive/refs/tags/${STAR_VERSION}.tar.gz" \
    && mkdir -p /opt/star-src \
    && tar -xzf /tmp/star.tar.gz -C /opt/star-src --strip-components=1 \
    && cd /opt/star-src/source \
    && make STAR \
    && install -m 0755 STAR /usr/local/bin/STAR \
    && rm -rf /tmp/star.tar.gz /opt/star-src

RUN curl -fsSL -o /tmp/arriba.tar.gz "https://github.com/suhrig/arriba/releases/download/v${ARRIBA_VERSION}/arriba_v${ARRIBA_VERSION}.tar.gz" \
    && mkdir -p /opt/arriba \
    && tar -xzf /tmp/arriba.tar.gz -C /opt/arriba --strip-components=1 \
    && install -m 0755 /opt/arriba/arriba /usr/local/bin/arriba \
    && install -m 0644 /opt/arriba/draw_fusions.R /opt/arriba-ui/draw_fusions.R \
    && install -m 0755 /opt/arriba/arriba_visualization.R /usr/local/bin/arriba_visualization.R \
    && rm -rf /tmp/arriba.tar.gz

COPY scripts/entrypoint.sh /opt/arriba-ui/entrypoint.sh
COPY scripts/run_pipeline.sh /opt/arriba-ui/run_pipeline.sh

RUN chmod +x /opt/arriba-ui/entrypoint.sh /opt/arriba-ui/run_pipeline.sh \
    && mkdir -p /data/input /data/output /data/references

WORKDIR /data
ENTRYPOINT ["/opt/arriba-ui/entrypoint.sh"]
CMD ["/opt/arriba-ui/run_pipeline.sh"]
