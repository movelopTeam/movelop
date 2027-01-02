// 비밀번호나 키가 들어 있을 파일. AI에 보내지 않고, 노트북에서 저장할 때도 코드와 섞지 않는다
export const isSecret = (path: string) =>
  /(^|\/)(\.env(\.[^/]+)?|[^/]*\.(pem|key|p8|p12|pfx|jks|keystore)|id_(rsa|dsa|ecdsa|ed25519)|\.(npmrc|netrc))$/i.test(
    path,
  ) && !/\.(example|sample|template)$/i.test(path);
