import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalTime;
import java.util.concurrent.atomic.AtomicInteger;

/** The program's own web page, served on this computer; the site shows it in a frame. */
public class Main {
    static final int PORT = 8080;

    public static void main(String[] args) throws IOException {
        var visits = new AtomicInteger();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
        server.createContext("/", exchange -> {
            byte[] page = ("<!doctype html><meta charset=utf-8><title>Java</title><h1>Hello from Java " + System.getProperty("java.version")
                    + "</h1><p>Visit " + visits.incrementAndGet() + ", at " + LocalTime.now().withNano(0) + "</p>").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "text/html; charset=utf-8");
            exchange.sendResponseHeaders(200, page.length);
            try (var body = exchange.getResponseBody()) {
                body.write(page);
            }
        });
        server.start();
        System.out.println("Serving on port " + PORT);
    }
}
