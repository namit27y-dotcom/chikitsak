import getpass
import httpx
import pymupdf

BASE_URL = "http://127.0.0.1:8000/api/v1"

email = input("Enter your CHIKITSAK login email: ").strip()
password = getpass.getpass("Enter your password (hidden): ")

doc = pymupdf.open()
page = doc.new_page()
page.insert_text(
    (72, 72),
    "SYNTHETIC DISCHARGE SUMMARY\n\n"
    "Patient discharged in stable condition.\n"
    "Take paracetamol 500 mg twice daily for 3 days.\n"
    "Follow up with the treating doctor in 7 days.\n"
    "Return to hospital for difficulty breathing or chest pain.",
    fontsize=12
)
pdf_bytes = doc.tobytes()
doc.close()

try:
    with httpx.Client(timeout=90) as client:
        login = client.post(
            f"{BASE_URL}/auth/login",
            json={"email": email, "password": password}
        )
        print("\nLOGIN STATUS:", login.status_code)
        login.raise_for_status()

        token = login.json()["access_token"]

        upload = client.post(
            f"{BASE_URL}/reports/extract",
            headers={"Authorization": f"Bearer {token}"},
            files={"file": ("synthetic-discharge-summary.pdf", pdf_bytes, "application/pdf")},
            data={"output_language": "English"}
        )
        print("EXTRACTION STATUS:", upload.status_code)

        result = upload.json()
        for key in [
            "id", "original_filename", "processing_status",
            "extraction_method", "extracted_text_preview", "error_message"
        ]:
            print(f"{key}: {result.get(key)}")

except Exception as exc:
    print("\nTEST FAILED:", type(exc).__name__)
    print(str(exc)[:600])
