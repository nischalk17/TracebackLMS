# Networking and the Web

## HTTP requests and responses

HTTP is the request and response protocol the web runs on. A client, usually a browser, sends a request and the server answers with a response. A request consists of a request line holding the method, the path and the protocol version, followed by headers and an optional body. A response starts with a status line holding the status code, followed by headers and a body such as an HTML page or a JSON document.

The method says what the client wants to do. GET reads a resource and must not change anything on the server, which makes it safe. POST submits data and usually creates something, PUT replaces a resource completely, PATCH changes part of one, and DELETE removes it. A method is idempotent when repeating the same request has the same effect as sending it once, which is true for GET, PUT and DELETE but not for POST.

HTTP is stateless, meaning each request is independent and the server keeps no memory of earlier requests from the same client. Applications that need to remember a user, such as a shopping cart or a login, add state on top with cookies. The server sends a cookie in a Set-Cookie header, and the browser returns it in a Cookie header on every later request to that site.

The Host header tells the server which website the request is for, which allows one machine to serve many domains. HTTP/1.1 keeps the connection open between requests so that it need not be rebuilt each time, and HTTP/2 goes further by multiplexing many requests over a single connection at the same time, instead of waiting for each response before sending the next request.

## TCP and UDP

TCP and UDP are the two main transport protocols that carry data between programs on different machines. Both use port numbers to tell which program on a machine should receive the data, so a web server listens on port 80 or 443 while a mail server listens on a different port. They differ sharply in how much they promise.

TCP is connection oriented and reliable. Before any data flows, the two sides perform a three-way handshake: the client sends SYN, the server answers with SYN-ACK, and the client replies with ACK. TCP then numbers the bytes it sends, the receiver acknowledges them, and anything not acknowledged is retransmitted, so the application receives every byte exactly once and in the original order.

TCP also protects the network and the receiver. Flow control uses a window so that a fast sender does not overwhelm a slow receiver, and congestion control slows the sender down when it detects packet loss, which keeps the shared network from collapsing. These guarantees cost extra round trips and, when one packet is lost, later data must wait until it is retransmitted, a delay called head-of-line blocking.

UDP is connectionless and makes no delivery promise: datagrams may be lost, duplicated or reordered, and there is no handshake, no retransmission and no congestion control. Because of its small overhead and low latency, UDP suits traffic where late data is useless, such as video calls, online games and DNS queries. The newer QUIC protocol, which carries HTTP/3, is built on top of UDP and adds its own reliability.

## DNS

The Domain Name System translates human-readable names such as example.com into the numeric IP addresses that computers use to reach each other. Without it, you would have to remember an address for every website. DNS is a distributed, hierarchical database, so no single server holds every name.

The hierarchy has three main levels. The root servers know where to find the servers for each top-level domain such as com or org. The top-level domain servers know which authoritative name servers are responsible for each domain registered under them. The authoritative name server for a domain holds the actual records and gives the final answer.

When your computer needs an address, it asks a recursive resolver, usually run by your internet provider or a public service. The resolver walks the hierarchy on your behalf, asking a root server, then a top-level domain server, then the authoritative server, and returns the answer. It caches the result for the number of seconds given in the record's TTL, or time to live, so repeated lookups are answered immediately.

Records have types. An A record maps a name to an IPv4 address and an AAAA record maps it to an IPv6 address. A CNAME record makes one name an alias of another, an MX record names the mail servers for a domain, and a TXT record holds arbitrary text, often used to prove ownership of a domain. Because resolvers cache answers for the TTL, a changed record can take that long to reach everyone, which people call DNS propagation.

## HTTPS and TLS

HTTPS is HTTP carried inside a TLS connection, normally on port 443. TLS gives three guarantees. Confidentiality means that an eavesdropper on the network cannot read the traffic. Integrity means that any tampering with the data in transit is detected. Authentication means that the client can verify it is really talking to the server it intended, not an impostor.

Authentication relies on certificates. A server presents a certificate that binds its domain name to a public key and is signed by a certificate authority, or CA, that the browser already trusts. The browser checks that the signature chain leads to a trusted CA, that the certificate names the domain being visited, and that it has not expired. A failed check produces the browser warning page.

The TLS handshake sets up the keys. The client sends a hello listing the algorithms it supports, the server replies with its certificate, and the two sides use a key exchange to agree on a shared secret that an eavesdropper cannot derive. Both then derive session keys from that secret. Asymmetric cryptography is used only for this handshake, because it is slow.

After the handshake, the bulk of the data is protected with fast symmetric encryption, such as AES, using the session keys. A server can also send the HSTS header, Strict-Transport-Security, which tells the browser to use HTTPS only for that site from then on, so that an attacker cannot trick a user into an unencrypted connection by downgrading to plain HTTP.

## Caching and CDNs

Caching stores a copy of a response so that later requests can be answered without contacting the origin server again. Browsers keep a cache, and so do shared proxies and content delivery networks. A cached response saves bandwidth and removes a network round trip, which makes pages load faster and reduces the load on the origin.

The server controls caching with the Cache-Control header. The max-age directive says how many seconds a response may be reused without asking again. The no-store directive forbids storing the response at all, which suits private data, while no-cache, despite its name, allows storing but requires the cache to revalidate with the server before each reuse.

Revalidation avoids downloading an unchanged file. The server sends an ETag header, an identifier for the current version of the resource, and the client sends it back in an If-None-Match header on the next request. If the resource has not changed, the server answers with status 304 Not Modified and no body, and the client reuses its stored copy.

A content delivery network, or CDN, is a set of servers placed in many locations that keep copies of your content close to users, so a visitor in another country is served from a nearby edge server instead of a distant origin. The hard part is invalidation, since stale copies may linger. A common solution is to put a version or a hash in the file name, so that changing a file changes its address and old cached copies are simply never requested again.

## REST and status codes

REST is a style for designing web APIs around resources, each identified by a URL such as a path for orders or for a single order. Clients act on resources with the standard HTTP methods, so the method says what to do and the URL says to what. A REST API is stateless: every request carries everything the server needs, such as an authentication token, so any server instance can handle it.

The status code in a response tells the client what happened, and the first digit gives the category. Codes starting with 2 mean success, with 200 OK for a normal result, 201 Created after a new resource is made, and 204 No Content when there is nothing to return. Codes starting with 3 mean redirection, such as 301 Moved Permanently, and codes starting with 4 mean the client made a mistake.

Among the client errors, 400 Bad Request means the request was malformed or failed validation, 401 Unauthorized means the client has not proven who it is, and 403 Forbidden means the server knows who the client is but does not allow the action. The code 404 Not Found means the resource does not exist, 409 Conflict means the request clashes with the current state, as with a duplicate, and 429 Too Many Requests tells the client it is being rate limited.

Codes starting with 5 mean the server failed even though the request was valid, for example 500 Internal Server Error for an unexpected failure and 503 Service Unavailable when the server is overloaded or down for maintenance. Clients may safely retry idempotent requests after a 503, while a 4xx error usually means retrying the same request will fail again. Large collections are returned in pages, with the client asking for a page and a page size, instead of in one huge response.
