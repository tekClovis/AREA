FROM eclipse-temurin:21-jdk

ARG ANDROID_CMDLINE_TOOLS=16111833
ENV ANDROID_HOME=/opt/android-sdk
ENV PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$PATH

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl unzip \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p $ANDROID_HOME/cmdline-tools \
    && curl -fsSL -o /tmp/cmdline-tools.zip \
       https://dl.google.com/android/repository/commandlinetools-linux-${ANDROID_CMDLINE_TOOLS}_latest.zip \
    && unzip -q /tmp/cmdline-tools.zip -d $ANDROID_HOME/cmdline-tools \
    && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest \
    && rm /tmp/cmdline-tools.zip \
    # cmdline-tools 16111833 replaced `sdkmanager --licenses` (now a no-op): installing the
    # packages AGP asks for writes the license file, and bakes the SDK into the image.
    && sdkmanager "platforms/android-37.2" "build-tools/36.0.0" "platform-tools"

WORKDIR /app
COPY . .

CMD ["sh", "./build-apk.sh"]
