/* The command ring between a program's graphics library and the display Worker.
 *
 * The program makes a memfd of ORIVON_RING_FILE_BYTES, maps it shared, fills the first four words and
 * `self`, connects to the socket named by ORIVON_GPU and sends the API's name with the descriptor, with the
 * version of its library ("gl orivon-protocol-gl:<made>.<sum>\n", or vk, one sendmsg; protocol.h). The display
 * Worker takes only its own version: it sets `conn` and `flags`, then `state` = READY, or closes the socket.
 * From there the socket only says that one side has gone: everything else is in this file.
 *
 *   0                      header
 *   ORIVON_RING_REPLY_AT   reply area: where a call's answer goes when it has no address of its own
 *   ORIVON_RING_DATA_AT    records, a ring of `ring_bytes` (a power of two)
 *
 * A record is `struct orivon_record` and its arguments, `bytes` long in all, a multiple of 8. It never
 * wraps: a record of ORIVON_OP_PAD fills the end. `head` and `tail` count bytes and run free (modulo
 * 2^32). A record with ORIVON_RECORD_SYNC is a call with an answer: the Worker adds 1 to `done` once
 * the answer is written and the program waits for that count. Records are done in order.
 *
 * Addresses in arguments are addresses in the program's memory. The Worker reads and writes them only
 * while the program waits for that same record, and only when ORIVON_RING_DIRECT is in `flags`.
 *
 * Sleeping: each side sets its `*_asleep` word, looks once more, then waits on the other's counter.
 * The one that moves a counter notifies only if the other says it sleeps. */
#ifndef ORIVON_RING_H
#define ORIVON_RING_H
#include <stdint.h>

#define ORIVON_RING_MAGIC 0x5550474fu /* "OGPU" */
#define ORIVON_RING_VERSION 2u
#define ORIVON_RING_API_GL 1u
#define ORIVON_RING_API_VK 2u

#define ORIVON_RING_HEADER_BYTES 4096u
#define ORIVON_RING_REPLY_BYTES 65536u
#define ORIVON_RING_BYTES (1u << 20)
#define ORIVON_RING_REPLY_AT ORIVON_RING_HEADER_BYTES
#define ORIVON_RING_DATA_AT (ORIVON_RING_REPLY_AT + ORIVON_RING_REPLY_BYTES)
#define ORIVON_RING_FILE_BYTES (ORIVON_RING_DATA_AT + ORIVON_RING_BYTES)

/* Data a record carries with it. More than this is passed by address, in a SYNC record. */
#define ORIVON_RING_INLINE_MAX 65536u

/* Byte offsets of the header's words, all uint32_t. Those waited on have a line of their own. */
#define ORIVON_RING_H_MAGIC 0
#define ORIVON_RING_H_VERSION 4
#define ORIVON_RING_H_API 8
#define ORIVON_RING_H_BYTES 12      /* ring_bytes */
#define ORIVON_RING_H_SELF 16       /* the program's address of this header */
#define ORIVON_RING_H_HEAD 64       /* program: bytes written */
#define ORIVON_RING_H_SERVER_ASLEEP 68
#define ORIVON_RING_H_TAIL 128      /* Worker: bytes consumed */
#define ORIVON_RING_H_CLIENT_ASLEEP 132
#define ORIVON_RING_H_DONE 192      /* Worker: SYNC records answered */
#define ORIVON_RING_H_STATE 196     /* 0 starting, then ORIVON_RING_READY or ORIVON_RING_DEAD */
#define ORIVON_RING_H_FLAGS 200
#define ORIVON_RING_H_CONN 204      /* unique in this display; high half of a frame token */
#define ORIVON_RING_H_UNSEEN 208    /* Worker: 1 while nothing this connection draws is seen; notified */
#define ORIVON_RING_H_ERROR 212     /* Worker: a GL error it found at a swap, or 0; the program sets it back to 0 */
#define ORIVON_RING_H_ASKS 216      /* program: 1 once it asks for errors in a running frame: a swap looks only then */

#define ORIVON_RING_READY 1u
#define ORIVON_RING_DEAD 2u         /* the Worker refused a record, or the context is gone */
#define ORIVON_RING_DIRECT 1u       /* flags: addresses of this program can be read and written */

#define ORIVON_OP_PAD 0u            /* either API: skip. Each API numbers its own from 1. */
#define ORIVON_RECORD_SYNC 1u       /* record flags */

struct orivon_record {
  uint16_t op;
  uint16_t flags;
  uint32_t bytes; /* of the whole record, header included, a multiple of 8 */
};
#endif
