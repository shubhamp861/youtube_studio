from colab_cli.common import state
from colab_cli.state import SessionState

sessions, assignments = state.sync_sessions()
print(f"Found {len(assignments)} assignments:")
for a in assignments:
    print(f"Endpoint: {a.endpoint} | Accelerator: {a.accelerator} | Variant: {a.variant}")
    # Create session state
    s = SessionState(
        name="t4",
        token=a.token,
        url=f"https://8080-{a.endpoint}-a.asia-southeast1.prod.r.colab.dev", # Or check client url
        endpoint=a.endpoint,
        token_expires_at=getattr(a, "token_expires_at", None),
        variant=a.variant.name if hasattr(a.variant, "name") else str(a.variant),
        accelerator=a.accelerator.value if hasattr(a.accelerator, "value") else str(a.accelerator),
        machine_shape=a.machine_shape.value if hasattr(a.machine_shape, "value") else str(a.machine_shape),
    )
    # Get actual URL from client if possible
    try:
        url = state.client._build_session_url(a.endpoint)
        s.url = url
    except Exception:
        pass
    state.store.add(s)
    print(f"Registered session 't4' for endpoint {a.endpoint}")
