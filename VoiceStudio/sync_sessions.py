from colab_cli.common import state

sessions, assignments = state.sync_sessions()
print("Sessions:", sessions)
print("Assignments:")
for a in assignments:
    print(f"Endpoint: {a.endpoint} | Variant: {a.variant} | Accelerator: {a.accelerator} | Shape: {a.machine_shape}")
