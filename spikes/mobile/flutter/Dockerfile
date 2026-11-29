FROM ghcr.io/cirruslabs/flutter:stable

WORKDIR /app
COPY pubspec.yaml analysis_options.yaml ./
COPY lib ./lib
COPY build-apk.sh ./

CMD ["sh", "./build-apk.sh"]
