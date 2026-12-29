// pkgs: openssl
/* OpenSSL (the eh build): digests, AES-GCM, RSA and EC keys, and a TLS handshake between two ends over memory. */
#include <openssl/evp.h>
#include <openssl/ssl.h>
#include <openssl/err.h>
#include <openssl/x509.h>
#include <openssl/rand.h>
#include "p.h"
static void hex (const char *id, const unsigned char *b, int n) { char s[200] = ""; for (int i = 0; i < n && i < 90; i++) sprintf (s + 2 * i, "%02x", b[i]); P (id, "%s", s); }
int main (void) {
	unsigned char md[64]; unsigned n = 0;
	EVP_Digest ("abc", 3, md, &n, EVP_sha256 (), NULL); hex ("openssl.sha256", md, n); EVP_Digest ("abc", 3, md, &n, EVP_sha3_512 (), NULL); hex ("openssl.sha3", md, 32);
	unsigned char key[32] = { 1 }, iv[12] = { 2 }, out[64], tag[16]; int l = 0;
	EVP_CIPHER_CTX *c = EVP_CIPHER_CTX_new (); EVP_EncryptInit_ex (c, EVP_aes_256_gcm (), NULL, key, iv); EVP_EncryptUpdate (c, out, &l, (const unsigned char *) "secret", 6); EVP_EncryptFinal_ex (c, out + l, &l); EVP_CIPHER_CTX_ctrl (c, EVP_CTRL_GCM_GET_TAG, 16, tag); hex ("openssl.aesgcm", out, 6); hex ("openssl.aesgcm.tag", tag, 16);
	P ("openssl.rand", "%d", RAND_bytes (md, 32));
	EVP_PKEY *rsa = EVP_RSA_gen (2048), *ec = EVP_EC_gen ("P-256"); P ("openssl.keygen", "%d %d", rsa != NULL, ec != NULL);
	X509 *x = X509_new (); ASN1_INTEGER_set (X509_get_serialNumber (x), 1); X509_gmtime_adj (X509_getm_notBefore (x), 0); X509_gmtime_adj (X509_getm_notAfter (x), 3600); X509_set_pubkey (x, ec);
	X509_NAME_add_entry_by_txt (X509_get_subject_name (x), "CN", MBSTRING_ASC, (const unsigned char *) "probe", -1, -1, 0); X509_set_issuer_name (x, X509_get_subject_name (x)); P ("openssl.sign", "%d", X509_sign (x, ec, EVP_sha256 ()) > 0);
	SSL_CTX *sc = SSL_CTX_new (TLS_server_method ()), *cc = SSL_CTX_new (TLS_client_method ()); SSL_CTX_use_certificate (sc, x); SSL_CTX_use_PrivateKey (sc, ec);
	SSL *s = SSL_new (sc), *cl = SSL_new (cc); BIO *a, *b; BIO_new_bio_pair (&a, 0, &b, 0); SSL_set_bio (s, a, a); SSL_set_bio (cl, b, b); SSL_set_accept_state (s); SSL_set_connect_state (cl);
	int ok1 = 0, ok2 = 0; for (int i = 0; i < 20 && !(ok1 == 1 && ok2 == 1); i++) { ok2 = SSL_do_handshake (cl); ok1 = SSL_do_handshake (s); }
	P ("openssl.tls.handshake", "%d %s %s", ok1 == 1 && ok2 == 1, SSL_get_version (cl), SSL_get_cipher_name (cl));
	char buf[16] = ""; SSL_write (cl, "hello", 5); SSL_read (s, buf, 5); P ("openssl.tls.data", "%s", buf);
	P ("openssl.verify.selfsigned", "%ld", SSL_get_verify_result (cl));
	SSL_CTX *d = SSL_CTX_new (TLS_client_method ()); int r = SSL_CTX_set_default_verify_paths (d); X509_STORE *st = SSL_CTX_get_cert_store (d); P ("openssl.defaultpaths", "%d %d", r, st != NULL);
	P ("end.tls", "ok"); return 0;
}
