from colab_cli.state import state

sessions = state.client.list()
print(f"Found {len(sessions)} active sessions on account:")
for s in sessions:
    print(f"Endpoint: {s.endpoint} | Accelerator: {s.accelerator} | Variant: {s.variant} | Shape: {s.machine_shape}")
