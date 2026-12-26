// A TV Samsung usa um certificado próprio na porta 8002, que o Android recusa por padrão.
// Este plugin faz as conexões WebSocket do app aceitarem esse certificado.
// O app só abre WebSocket com a TV, na rede local.
const { withMainApplication } = require('expo/config-plugins');

const IMPORTS = `import com.facebook.react.modules.websocket.WebSocketModule
import java.security.SecureRandom
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
`;

const SETUP = `    val tvTrust = object : X509TrustManager {
      override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}
      override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {}
      override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
    }
    val tvSsl = SSLContext.getInstance("TLS")
    tvSsl.init(null, arrayOf(tvTrust), SecureRandom())
    WebSocketModule.setCustomClientBuilder { builder ->
      builder.sslSocketFactory(tvSsl.socketFactory, tvTrust)
      builder.hostnameVerifier { _, _ -> true }
    }
`;

module.exports = function withTvCert(config) {
  return withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('WebSocketModule.setCustomClientBuilder')) {
      src = src.replace('import expo.modules.ApplicationLifecycleDispatcher', IMPORTS + 'import expo.modules.ApplicationLifecycleDispatcher');
      src = src.replace('    super.onCreate()\n', '    super.onCreate()\n' + SETUP);
    }
    cfg.modResults.contents = src;
    return cfg;
  });
};
