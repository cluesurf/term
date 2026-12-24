// Rust Multicast DNS (RFC 6762) transport runtime using `std::net::UdpSocket`
// multicast on 224.0.0.251:5353. Reached only through
// `@fate/base/network/mdns`.
mod network_mdns {
    pub async fn query(packet: Vec<u8>, timeout_milliseconds: i64) -> Vec<Vec<u8>> {
        let timeout_ms = if timeout_milliseconds < 50 {
            50_u64
        } else {
            timeout_milliseconds as u64
        };
        let mut packets: Vec<Vec<u8>> = Vec::new();
        if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
            let _ = socket.join_multicast_v4(
                &std::net::Ipv4Addr::new(224, 0, 0, 251),
                &std::net::Ipv4Addr::UNSPECIFIED,
            );
            let _ = socket.set_read_timeout(Some(std::time::Duration::from_millis(timeout_ms)));
            if socket.send_to(&packet, "224.0.0.251:5353").is_ok() {
                let deadline =
                    std::time::Instant::now() + std::time::Duration::from_millis(timeout_ms);
                let mut buffer = [0_u8; 4096];
                while std::time::Instant::now() < deadline {
                    match socket.recv_from(&mut buffer) {
                        Ok((count, _)) if count > 0 => packets.push(buffer[..count].to_vec()),
                        _ => break,
                    }
                }
            }
        }
        packets
    }

    pub async fn advertise(packet: Vec<u8>) -> bool {
        match std::net::UdpSocket::bind("0.0.0.0:0") {
            Ok(socket) => socket.send_to(&packet, "224.0.0.251:5353").is_ok(),
            Err(_) => false,
        }
    }
}
