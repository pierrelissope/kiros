"""Integration probe shared by the disposable PostgreSQL replica harness."""

import concurrent.futures
import threading
import uuid

from kiros.core import RPCError
from kiros.pool import Ledger


class PostgresPoolCases:
    def test_two_postgres_dispatchers_share_one_capacity_reservation(self):
        workspace = "pool-" + uuid.uuid4().hex
        descriptor = {
            "workspace_id": workspace,
            "database": self.config,
            "members": {"a": 1, "b": 1},
            "capacity": 1,
        }
        entries = {"a": {"principal": "agent-a"}, "b": {"principal": "agent-b"}}
        ledger = Ledger(descriptor)
        for rid in entries:
            ledger.register(rid)
        barrier = threading.Barrier(2)

        def claim():
            barrier.wait(timeout=10)
            return Ledger(descriptor).reserve(entries, set())

        with concurrent.futures.ThreadPoolExecutor(2) as executor:
            pending = [executor.submit(claim) for _ in range(2)]
            results = [f.result(timeout=15) for f in pending]
        self.assertCountEqual(
            [status for _, status in results], ["reserved", "at_capacity"]
        )
        rid, token = next(reservation for reservation, status in results if reservation)
        ledger.authorize(token, rid, entries[rid]["principal"], "work1", 1, True)
        Ledger(descriptor).control("cancel")
        with self.assertRaises(RPCError):
            ledger.authorize(token, rid, entries[rid]["principal"], "work1", 1, True)
        ledger.release(token)
        ledger.control("resume")
        self.assertEqual(ledger.reserve(entries, set())[0][0], "b")
