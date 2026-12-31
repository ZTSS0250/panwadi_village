import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;

import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Collections;

/** Signs an APK, aligns it, and checks the result. Usage: java -cp apksig.jar Sign.java in.apk out.apk keystore password alias */
public class Sign {
    public static void main(String[] args) throws Exception {
        char[] password = args[3].toCharArray();
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (FileInputStream file = new FileInputStream(args[2])) {
            store.load(file, password);
        }

        ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder(args[4], (PrivateKey) store.getKey(args[4], password),
                Collections.singletonList((X509Certificate) store.getCertificate(args[4]))).build();
        File output = new File(args[1]);
        new ApkSigner.Builder(Collections.singletonList(signer))
                .setInputApk(new File(args[0]))
                .setOutputApk(output)
                .setMinSdkVersion(26)
                .setV1SigningEnabled(true)
                .setV2SigningEnabled(true)
                .setV3SigningEnabled(true)
                .build()
                .sign();

        ApkVerifier.Result result = new ApkVerifier.Builder(output).setMinCheckedPlatformVersion(26).build().verify();
        for (Object problem : result.getErrors()) System.out.println("ERROR " + problem);
        for (Object problem : result.getWarnings()) System.out.println("WARNING " + problem);
        System.out.println("signature verified: " + result.isVerified() + " (v1 " + result.isVerifiedUsingV1Scheme() + ", v2 " + result.isVerifiedUsingV2Scheme() + ", v3 " + result.isVerifiedUsingV3Scheme() + ")");
        if (!result.isVerified()) System.exit(1);
    }
}
