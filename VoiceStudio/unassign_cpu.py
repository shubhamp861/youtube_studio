from colab_cli.common import state
import time

print("Unassigning CPU session m-s-usc1c9-34tfo2or3vb1v...")
try:
    state.client.unassign("m-s-usc1c9-34tfo2or3vb1v")
    print("Unassigned successfully.")
except Exception as e:
    print("Unassign note:", e)

time.sleep(3)

print("Checking assignments...")
sessions, assignments = state.sync_sessions()
print(f"Remaining active assignments: {len(assignments)}")
