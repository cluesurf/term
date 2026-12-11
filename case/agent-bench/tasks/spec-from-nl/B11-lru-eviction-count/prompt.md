# B11: LRU Cache Miss Counter

Implement `count-cache-misses` (TypeScript: `countCacheMisses`, Rust: `count_cache_misses`) taking an integer `capacity` and a list of integer keys `accesses`, simulating a Least Recently Used (LRU) cache starting empty and returning the total number of cache misses.

Requirements:
- If `capacity <= 0`, every access is a miss.
- A hit moves the accessed key to most-recently-used position without incrementing misses.
- A miss increments misses, inserts the key as most-recently-used, and evicts the least-recently-used key when capacity would be exceeded.
