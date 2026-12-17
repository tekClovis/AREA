# Builds the Android APK. Build from the repo root; compose service `apk` runs it:
#   docker compose run --rm apk   ->   out/area.apk
# Proven in spikes/mobile/workspaces (#22).
FROM eclipse-temurin:17-jdk AS jdk

FROM node:24-bookworm

ARG ANDROID_CMDLINE_TOOLS=13114758
ENV JAVA_HOME=/opt/java/openjdk \
    ANDROID_HOME=/opt/android-sdk
ENV PATH=$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH
# CMake (3.17+) reads these, so React Native's C++ compiles through ccache; its
# cache lives in the ccache volume (compose.yaml), so later builds reuse it.
ENV CMAKE_C_COMPILER_LAUNCHER=ccache \
    CMAKE_CXX_COMPILER_LAUNCHER=ccache \
    CCACHE_DIR=/home/node/.ccache \
    CCACHE_MAXSIZE=5G

COPY --from=jdk /opt/java/openjdk /opt/java/openjdk

RUN apt-get update \
    && apt-get install -y --no-install-recommends unzip ccache \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p $ANDROID_HOME/cmdline-tools \
    && curl -fsSL -o /tmp/cmdline-tools.zip \
       https://dl.google.com/android/repository/commandlinetools-linux-${ANDROID_CMDLINE_TOOLS}_latest.zip \
    && unzip -q /tmp/cmdline-tools.zip -d $ANDROID_HOME/cmdline-tools \
    && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest \
    && rm /tmp/cmdline-tools.zip \
    && yes | sdkmanager --licenses > /dev/null \
    && sdkmanager "platform-tools" \
    && mkdir -p /repo /home/node/.gradle /home/node/.ccache \
    && chown -R node:node $ANDROID_HOME /repo /home/node/.gradle /home/node/.ccache

# Build as node (uid 1000): Gradle writes to the SDK and the cache, prebuild to /repo.
USER node

# Same pattern as apps/web: the manifests first, so `npm ci` stays cached.
WORKDIR /repo
COPY --chown=node:node package.json package-lock.json tsconfig.base.json ./
COPY --chown=node:node apps/mobile/package.json apps/mobile/
COPY --chown=node:node packages/shared/package.json packages/shared/
RUN npm ci --workspace @area/mobile --include-workspace-root
COPY --chown=node:node packages/shared packages/shared
COPY --chown=node:node apps/mobile apps/mobile
COPY --chown=node:node scripts/build-apk.sh scripts/keep-cxx.gradle scripts/
# Mount point of the android-project volume: an empty volume takes this
# directory's owner, so prebuild (as node) can write to it.
RUN mkdir apps/mobile/android

# Gradle downloads the platform, build-tools and NDK versions React Native asks for.
CMD ["sh", "./scripts/build-apk.sh"]
