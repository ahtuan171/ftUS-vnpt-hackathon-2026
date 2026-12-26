"""Tạo lại toàn bộ file giả lập trong data/samples: make samples

Nội dung mô phỏng bố cục HSMT mua sắm hàng hóa, nhưng mọi tên, mã và số liệu đều bịa. Script tự kiểm tra trước khi ghi:
- HSMT của T1-T3 phải khớp số trang và câu gốc trong data/requirements.json;
- bộ đọc theo mẫu câu phải tìm ra đúng các yêu cầu đã định, không thừa không thiếu.
Vì vậy khi thêm chữ vào HSMT, tránh đặt "phải", "có", "nộp", "tối thiểu" chung câu với tên một điều kiện khác.
"""

import json
import subprocess
from io import BytesIO
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepInFrame, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from engine import discovery, patterns
from engine.extract.pipeline import read_pages

DATA = Path(__file__).resolve().parents[1] / "data"
OUT = DATA / "samples"
NOTICE = "Tài liệu giả lập cho bản demo BidScale AI, không có giá trị pháp lý."
COMPANY = "Công ty giả lập An Phát Demo"
WIDTH, HEIGHT = A4[0] - 120, A4[1] - 130

BODY = ParagraphStyle("body", fontName="Serif", fontSize=13, leading=20, alignment=TA_JUSTIFY, spaceAfter=8)
LEFT = ParagraphStyle("left", parent=BODY, alignment=0)
ITEM = ParagraphStyle("item", parent=LEFT, leftIndent=16)
CELL = ParagraphStyle("cell", parent=LEFT, fontSize=12, leading=16.5, spaceAfter=0)
HEAD = ParagraphStyle("head", parent=CELL, fontName="Serif-Bold")
H1 = ParagraphStyle("h1", fontName="Serif-Bold", fontSize=14, leading=20, alignment=TA_CENTER, spaceAfter=10)
H2 = ParagraphStyle("h2", fontName="Serif-Bold", fontSize=13.5, leading=20, spaceBefore=8, spaceAfter=6)
MID = ParagraphStyle("mid", parent=BODY, alignment=TA_CENTER)
BIG = ParagraphStyle("big", parent=H1, fontSize=20, leading=28)


def fonts():
    for name, style in (("Serif", "Regular"), ("Serif-Bold", "Bold"), ("Serif-Italic", "Italic")):
        path = subprocess.run(["fc-match", "-f", "%{file}", f"Liberation Serif:style={style}"], capture_output=True, text=True, check=True).stdout
        if "LiberationSerif" not in path:
            raise SystemExit("Cần cài phông Liberation Serif (gói ttf-liberation hoặc fonts-liberation)")
        pdfmetrics.registerFont(TTFont(name, path))
    pdfmetrics.registerFontFamily("Serif", normal="Serif", bold="Serif-Bold", italic="Serif-Italic", boldItalic="Serif-Bold")


p = lambda text: Paragraph(text, BODY)
h1, h2 = lambda text: Paragraph(text, H1), lambda text: Paragraph(text, H2)
items = lambda *texts: [Paragraph(f"• {t}", ITEM) for t in texts]


def table(head: list[str], rows: list[list[str]], widths: list[float]) -> Table:
    cells = [[Paragraph(c, HEAD) for c in head]] + [[Paragraph(c, CELL) for c in row] for row in rows]
    return Table(cells, colWidths=[WIDTH * w for w in widths], repeatRows=1, spaceBefore=4, spaceAfter=8, style=TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#808080")), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#ececec")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))


def build(name: str, pages: list[list]) -> bytes:
    """Mỗi phần tử của `pages` là đúng một trang, để số trang của câu gốc không trôi."""
    def frame(canvas, doc):
        canvas.setFont("Serif-Italic", 9)
        canvas.setFillGray(0.35)
        canvas.drawCentredString(A4[0] / 2, A4[1] - 34, NOTICE)
        canvas.line(60, A4[1] - 41, A4[0] - 60, A4[1] - 41)
        canvas.drawCentredString(A4[0] / 2, 30, f"{name}, trang {doc.page} / {len(pages)}")

    story = []
    for n, page in enumerate(pages):
        used = sum(f.wrap(WIDTH, HEIGHT)[1] + f.getSpaceBefore() + f.getSpaceAfter() for f in page)
        if used > HEIGHT * 1.12:
            raise SystemExit(f"{name}: trang {n + 1} dài quá một trang giấy ({used / HEIGHT:.0%})")
        story += ([PageBreak()] if n else []) + [KeepInFrame(WIDTH, HEIGHT, page, mode="shrink")]
    out = BytesIO()
    SimpleDocTemplate(out, pagesize=A4, leftMargin=54, rightMargin=54, topMargin=54, bottomMargin=54, title=name,
                      author="BidScale AI (tài liệu giả lập)", invariant=1).build(story, onFirstPage=frame, onLaterPages=frame)
    return out.getvalue()


# ---------- Các gói ----------

Q = {
    "legal": "Có giấy chứng nhận đăng ký doanh nghiệp còn hiệu lực",
    "iso9": "Có chứng chỉ ISO 9001 còn hiệu lực đến thời điểm đóng thầu",
    "iso27": "Có chứng chỉ ISO 27001 còn hiệu lực đến thời điểm đóng thầu",
    "uq": "Có giấy ủy quyền bán hàng của nhà sản xuất",
    "bctc": "Nộp báo cáo tài chính của 3 năm gần nhất",
    "revenue": "Doanh thu bình quân hằng năm tối thiểu {} tỷ VND",
    "contract": "Đã hoàn thành hợp đồng tương tự có giá trị tối thiểu {} tỷ VND",
    "ram": "RAM tối thiểu {} GB", "ssd": "Ổ cứng SSD tối thiểu {} GB", "warranty": "Thời gian bảo hành tối thiểu {} tháng",
    "energy": "Ưu tiên thiết bị có chứng nhận tiết kiệm năng lượng",
}

SSD_NOTE = " (ưu tiên, không bắt buộc)"

# `order` là trang của từng phần; vị trí các phần chứa câu gốc của T1-T3 phải khớp requirements.json.
TENDERS = {
    "T1": dict(
        file="HSMT_T1_gia-lap.pdf", code="T1", name="Mua sắm máy tính xách tay cho khối văn phòng", buyer="Văn phòng Minh Họa (giả lập)",
        project="Trang bị thiết bị làm việc năm 2027", budget="9.850.000.000", bond="147.000.000", days=45, place="Trụ sở chính, tầng 2 đến tầng 6",
        close="15/01/2027", revenue=20, contract=6, ram=16, ssd=512, warranty=36, cpu="8 nhân, xung nhịp cơ bản 1,7 GHz", screen="14 inch, Full HD, chống chói",
        goods=[("Máy tính xách tay văn phòng", "420", "chiếc"), ("Túi đựng máy tính", "420", "chiếc"), ("Chuột không dây", "420", "chiếc"), ("Đế chuyển đổi USB-C", "150", "chiếc")],
        order="cover toc cd1 cd2 cd3 bdl1 tc legal jv conflict valid iso9 env overview finance finance2 contract staff tech price form scope spec deliver accept pack warranty special agreement"),
    "T2": dict(
        file="HSMT_T2_gia-lap.pdf", code="T2", name="Trang bị máy trạm di động và phần mềm bảo mật", buyer="Trung tâm Dữ liệu Minh Họa (giả lập)",
        project="Nâng cao năng lực an toàn thông tin giai đoạn 2027–2028", budget="16.200.000.000", bond="243.000.000", days=60, place="Phòng máy A và phòng máy B",
        close="15/01/2027", revenue=30, contract=10, ram=32, ssd=512, warranty=36, energy=True, cpu="14 nhân, xung nhịp cơ bản 2,3 GHz", screen="16 inch, 2560 x 1600, phủ 100% sRGB",
        goods=[("Máy trạm di động", "180", "chiếc"), ("Phần mềm bảo vệ thiết bị đầu cuối, 3 năm", "180", "bản quyền"), ("Bộ quản trị bảo mật tập trung", "1", "bộ"), ("Khóa bảo mật vật lý", "200", "chiếc")],
        order="cover toc cd1 cd2 cd3 bdl1 bdl2 tc legal jv conflict valid iso9 iso27 overview finance finance2 contract staff tech price form scope spec spec2 deliver accept pack warranty special agreement"),
    "T3": dict(
        file="HSMT_T3_gia-lap.pdf", code="T3", name="Mua sắm thiết bị CNTT cho cơ sở đào tạo", buyer="Trường Cao đẳng Minh Họa (giả lập)",
        project="Hiện đại hóa phòng học thực hành", budget="7.300.000.000", bond="109.000.000", days=40, place="Phòng thực hành 101 đến 108",
        close="15/01/2027", revenue=15, contract=5, ram=16, ssd=1024, ssd_optional=True, warranty=24, cpu="6 nhân, xung nhịp cơ bản 2,0 GHz", screen="15,6 inch, Full HD",
        goods=[("Máy tính xách tay cho phòng thực hành", "320", "chiếc"), ("Màn hình rời 24 inch", "40", "chiếc"), ("Tủ sạc máy tính 40 ngăn", "8", "tủ"), ("Bộ chuyển mạch 24 cổng", "8", "bộ")],
        order="cover toc cd1 cd2 bdl1 tc legal conflict uq valid iso9 overview finance finance2 contract tech price form scope spec spec2 deliver accept pack warranty special agreement"),
    "GL-2026-001": dict(
        file="HSMT_GL-2026-001_gia-lap.pdf", code="GL-2026-001", name="Mua sắm máy tính xách tay phục vụ chuyển đổi số", buyer="Ban Quản lý dự án Minh Họa 1 (giả lập)",
        project="Chuyển đổi số khối hành chính năm 2027", budget="11.400.000.000", bond="171.000.000", days=45, place="12 điểm bàn giao theo phụ lục địa điểm",
        close="29/01/2027", revenue=25, contract=8, ram=16, ssd=512, warranty=24, energy=True, cpu="8 nhân, xung nhịp cơ bản 1,8 GHz", screen="14 inch, Full HD, chống chói",
        goods=[("Máy tính xách tay", "510", "chiếc"), ("Phần mềm văn phòng", "510", "bản quyền"), ("Balo đựng máy", "510", "chiếc")],
        order="cover toc cd1 cd2 cd3 bdl1 bdl2 tc legal jv conflict valid iso9 overview finance finance2 contract staff tech price form scope spec spec2 deliver accept pack warranty special agreement"),
    "GL-2026-002": dict(
        file="HSMT_GL-2026-002_gia-lap.pdf", code="GL-2026-002", name="Trang bị máy trạm đồ họa cho trung tâm thiết kế", buyer="Trung tâm Thiết kế Minh Họa (giả lập)",
        project="Đầu tư hạ tầng thiết kế và mô phỏng", budget="48.600.000.000", bond="729.000.000", days=75, place="Trung tâm thiết kế, nhà C",
        close="05/02/2027", revenue=60, contract=25, ram=64, ssd=2048, warranty=36, iso27=True, cpu="24 nhân, xung nhịp cơ bản 2,5 GHz", screen="Hai màn hình 27 inch, độ phân giải 4K",
        goods=[("Máy trạm đồ họa", "260", "bộ"), ("Màn hình 27 inch 4K", "520", "chiếc"), ("Thiết bị lưu trữ dùng chung 200 TB", "1", "hệ thống"), ("Phần mềm quản lý kết xuất", "260", "bản quyền")],
        order="cover toc cd1 cd2 cd3 bdl1 bdl2 tc legal jv conflict valid iso9 iso27 overview finance finance2 contract staff tech price form scope spec spec2 deliver accept pack warranty special agreement"),
}

CHAPTERS = [("cd1", "Chương I. Chỉ dẫn nhà thầu"), ("bdl1", "Chương II. Bảng dữ liệu đấu thầu"), ("tc", "Chương III. Tiêu chuẩn đánh giá hồ sơ dự thầu"),
            ("form", "Chương IV. Biểu mẫu mời thầu và dự thầu"), ("scope", "Chương V. Yêu cầu về kỹ thuật"),
            ("special", "Chương VI. Điều kiện của hợp đồng"), ("agreement", "Chương VII. Biểu mẫu hợp đồng")]


def tender_pages(t: dict) -> list[list]:
    order = t["order"].split()
    title = dict(CHAPTERS)
    vnd = t["budget"]
    goods = [[str(n), name, quantity, unit] for n, (name, quantity, unit) in enumerate(t["goods"], 1)]
    ssd = f"• {Q['ssd'].format(t['ssd'])}" + (SSD_NOTE if t.get("ssd_optional") else "")

    parts = {
        "cover": [
            Spacer(1, 40), Paragraph(t["buyer"].upper(), H1), Spacer(1, 70), Paragraph("Hồ sơ mời thầu", BIG),
            Paragraph("Mua sắm hàng hóa, một giai đoạn một túi hồ sơ", MID), Spacer(1, 30), Paragraph(t["name"], BIG), Spacer(1, 30),
            table(["Thông tin", "Nội dung"], [
                ["Mã gói", t["code"]], ["Tên dự toán mua sắm", t["project"]], ["Hình thức lựa chọn nhà thầu", "Đấu thầu rộng rãi trong nước, qua mạng"],
                ["Loại hợp đồng", "Trọn gói"], ["Phát hành ngày", "21/12/2026"], ["Thời điểm đóng thầu", f"09 giờ 00, ngày {t['close']}"]], [.4, .6]),
            Spacer(1, 90), Paragraph("Đại diện bên mời thầu<br/><i>(Bản giả lập, không ký tên, không đóng dấu)</i>", MID)],
        "toc": [
            h1("Mục lục"), table(["Nội dung", "Trang"], [[name, str(order.index(key) + 1)] for key, name in CHAPTERS], [.85, .15]),
            h2("Từ ngữ viết tắt"), table(["Viết tắt", "Nghĩa"], [
                ["HSMT", "Hồ sơ mời thầu."], ["HSDT", "Hồ sơ dự thầu."], ["CDNT", "Chỉ dẫn nhà thầu."], ["BDL", "Bảng dữ liệu đấu thầu."],
                ["ĐKHĐ", "Điều kiện của hợp đồng."], ["VND", "Đồng Việt Nam."]], [.25, .75]),
            h2("Mô tả tóm tắt"),
            p(f"{t['buyer']} mời các nhà thầu quan tâm tham dự gói thầu “{t['name']}” thuộc dự toán “{t['project']}”. Hồ sơ này gồm ba phần: thủ tục đấu thầu, yêu cầu về kỹ thuật, điều kiện và biểu mẫu hợp đồng."),
            p("Khi nội dung giữa các chương khác nhau, Bảng dữ liệu đấu thầu được ưu tiên áp dụng so với Chỉ dẫn nhà thầu; điều kiện cụ thể được ưu tiên áp dụng so với điều kiện chung.")],
        "cd1": [
            h1(title["cd1"]), h2("Mục 1. Phạm vi gói thầu"),
            p("1.1. Bên mời thầu nêu tại BDL phát hành hồ sơ này để lựa chọn nhà thầu cung cấp hàng hóa và dịch vụ liên quan mô tả tại Chương V."),
            p("1.2. Tên gói thầu, nguồn vốn, thời gian thực hiện và loại hợp đồng được quy định tại BDL."),
            h2("Mục 2. Giải thích từ ngữ"),
            p("2.1. “Ngày” là ngày theo dương lịch, tính cả ngày nghỉ cuối tuần, nghỉ lễ và nghỉ Tết theo quy định của pháp luật lao động."),
            p("2.2. “Thời điểm đóng thầu” là thời điểm hết hạn nhận hồ sơ dự thầu, được thông báo trên hệ thống và ghi tại BDL."),
            p("2.3. “Hàng hóa” gồm máy móc, thiết bị, phần mềm thương mại, vật tư, phụ kiện đi kèm và tài liệu hướng dẫn sử dụng."),
            h2("Mục 3. Hành vi bị cấm"),
            p("3.1. Đưa, nhận, môi giới hối lộ; lợi dụng chức vụ để can thiệp trái pháp luật vào hoạt động đấu thầu."),
            p("3.2. Thông thầu dưới mọi hình thức, gồm thỏa thuận rút hồ sơ, thỏa thuận để một bên thắng thầu, từ chối cung cấp hàng hóa cho nhà thầu khác nhằm hạn chế cạnh tranh."),
            p("3.3. Gian lận, gồm cố ý cung cấp thông tin, tài liệu không trung thực hoặc làm giả hồ sơ, tài liệu trong đấu thầu."),
            p("3.4. Cản trở, gồm hủy hoại, lừa dối, che giấu chứng cứ hoặc đe dọa bất kỳ bên nào nhằm ngăn chặn việc làm rõ hành vi vi phạm.")],
        "cd2": [
            h2("Mục 4. Làm rõ và sửa đổi hồ sơ mời thầu"),
            p("4.1. Nhà thầu gửi đề nghị làm rõ qua hệ thống trước thời điểm đóng thầu ít nhất 03 ngày làm việc. Bên mời thầu trả lời công khai trên hệ thống, không nêu tên nhà thầu đề nghị."),
            p("4.2. Trường hợp sửa đổi hồ sơ, bên mời thầu đăng quyết định sửa đổi kèm nội dung sửa đổi trước thời điểm đóng thầu ít nhất 10 ngày. Nếu không đủ thời gian, thời điểm đóng thầu được gia hạn tương ứng."),
            h2("Mục 5. Chi phí dự thầu"),
            p("5.1. Nhà thầu chịu mọi chi phí liên quan đến việc chuẩn bị và gửi hồ sơ. Bên mời thầu không chịu trách nhiệm về các chi phí này trong mọi trường hợp."),
            h2("Mục 6. Ngôn ngữ và đồng tiền"),
            p("6.1. Hồ sơ dự thầu và văn bản trao đổi được viết bằng tiếng Việt. Tài liệu kỹ thuật bằng tiếng nước ngoài kèm bản dịch phần được trích dẫn."),
            p("6.2. Đồng tiền dự thầu và thanh toán là đồng Việt Nam."),
            h2("Mục 7. Thành phần hồ sơ dự thầu"),
            *items("Đơn dự thầu theo Mẫu số 01.", "Thỏa thuận liên danh theo Mẫu số 02, đối với nhà thầu liên danh.", "Bảo đảm dự thầu theo Mẫu số 03.",
                   "Tài liệu về tư cách hợp lệ, năng lực và kinh nghiệm theo Chương III.", "Đề xuất kỹ thuật và bảng tuyên bố đáp ứng theo Chương V.", "Bảng giá dự thầu theo Mẫu số 06."),
            p("7.2. Nhà thầu chịu trách nhiệm về tính chính xác của thông tin kê khai trên biểu mẫu điện tử và của tệp đính kèm.")],
        "cd3": [
            h2("Mục 8. Giá dự thầu"),
            p("8.1. Giá dự thầu ghi trong đơn dự thầu bao gồm toàn bộ thuế, phí, lệ phí, chi phí vận chuyển, lắp đặt và cài đặt tại nơi sử dụng."),
            p("8.2. Nhà thầu chào đủ khối lượng của tất cả danh mục. Danh mục bỏ trống đơn giá được hiểu là đã phân bổ vào danh mục khác."),
            p("8.3. Trường hợp giảm giá, nhà thầu nêu rõ cách phân bổ; nếu không nêu, giá trị giảm được chia đều theo tỷ lệ cho mọi danh mục."),
            h2("Mục 9. Hiệu lực hồ sơ và bảo đảm dự thầu"),
            p("9.1. Hồ sơ dự thầu và bảo đảm dự thầu giữ hiệu lực theo số ngày quy định tại BDL, kể từ ngày đóng thầu."),
            p("9.2. Bảo đảm dự thầu của nhà thầu không trúng thầu được hoàn trả trong 14 ngày kể từ ngày kết quả lựa chọn nhà thầu được công khai."),
            p("9.3. Bảo đảm dự thầu không được hoàn trả khi nhà thầu rút hồ sơ sau thời điểm đóng thầu, từ chối thương thảo hoặc từ chối ký hợp đồng mà không do bất khả kháng."),
            h2("Mục 10. Mở thầu"),
            p("10.1. Việc mở thầu tiến hành công khai trên hệ thống trong vòng 02 giờ kể từ thời điểm đóng thầu. Biên bản mở thầu ghi tên nhà thầu, giá dự thầu, tỷ lệ giảm giá và thời gian thực hiện."),
            h2("Mục 11. Làm rõ hồ sơ dự thầu"),
            p("11.1. Sau khi mở thầu, nhà thầu giải trình theo yêu cầu của bên mời thầu, với điều kiện không làm thay đổi bản chất của hồ sơ và không thay đổi giá dự thầu."),
            p("11.2. Thời hạn trả lời là 03 ngày làm việc kể từ ngày nhận văn bản. Quá thời hạn này, bên mời thầu đánh giá theo tài liệu hiện nhận được.")],
        "bdl1": [
            h1(title["bdl1"]),
            table(["Mục", "Nội dung quy định"], [
                ["CDNT 1.1", f"Bên mời thầu: {t['buyer']}."], ["CDNT 1.2", f"Tên gói thầu: {t['name']}. Mã gói: {t['code']}."],
                ["CDNT 1.2", f"Dự toán mua sắm: {t['project']}. Nguồn vốn: ngân sách chi thường xuyên (số liệu giả lập)."],
                ["CDNT 1.2", f"Giá gói thầu: {vnd} VND, đã bao gồm thuế giá trị gia tăng."],
                ["CDNT 1.2", f"Thời gian thực hiện gói thầu: {t['days']} ngày kể từ ngày hợp đồng được ký."],
                ["CDNT 2.2", f"Thời điểm đóng thầu: 09 giờ 00, ngày {t['close']}."],
                ["CDNT 4.1", "Hình thức làm rõ: gửi qua hệ thống. Không tổ chức hội nghị tiền đấu thầu."],
                ["CDNT 9.1", "Hiệu lực hồ sơ dự thầu: 90 ngày. Hiệu lực bảo đảm dự thầu: 120 ngày."],
                ["CDNT 9.2", f"Giá trị bảo đảm dự thầu: {t['bond']} VND. Hình thức: thư bảo lãnh của tổ chức tín dụng hoặc bảo hiểm bảo lãnh."],
                ["CDNT 10.1", "Mở thầu ngay sau khi đóng thầu, trên hệ thống."]], [.18, .82]),
            p("Các mục CDNT không in trong bản này được áp dụng theo mẫu đầy đủ đăng trên hệ thống.")],
        "bdl2": [
            h2("Bảng dữ liệu đấu thầu (tiếp theo)"),
            table(["Mục", "Nội dung quy định"], [
                ["CDNT 12", "Nhà thầu phụ: tối đa 20% giá dự thầu, áp dụng cho dịch vụ vận chuyển và lắp đặt."],
                ["CDNT 13", "Phương pháp đánh giá năng lực và kỹ thuật: đạt hoặc không đạt. Phương pháp đánh giá về giá: giá thấp nhất."],
                ["CDNT 14", "Ưu đãi hàng sản xuất trong nước: áp dụng theo quy định hiện hành, nhà thầu kê khai xuất xứ tại Mẫu số 07."],
                ["CDNT 15", "Thương thảo hợp đồng: trực tiếp hoặc trực tuyến, trong 05 ngày làm việc kể từ ngày nhận thông báo."],
                ["CDNT 16", "Tùy chọn mua thêm: không áp dụng."],
                ["CDNT 17", "Bảo đảm thực hiện hợp đồng: 3% giá hợp đồng, hiệu lực đến khi hai bên ký biên bản nghiệm thu bàn giao."],
                ["CDNT 18", "Thông báo kết quả: trong 05 ngày làm việc kể từ ngày phê duyệt."],
                ["CDNT 19", f"Địa chỉ tiếp nhận kiến nghị: Bộ phận mua sắm, {t['buyer']}, số 1 đường Ví Dụ, phường Minh Họa."]], [.18, .82]),
            h2("Lịch dự kiến"),
            table(["Công việc", "Thời gian"], [
                ["Phát hành hồ sơ", "Từ 21/12/2026 đến thời điểm đóng thầu"], ["Hạn gửi đề nghị làm rõ", "Trước thời điểm đóng thầu 03 ngày làm việc"],
                ["Đánh giá hồ sơ", "Trong 25 ngày kể từ ngày mở thầu"], ["Phê duyệt kết quả", "Trong 10 ngày kể từ ngày nhận tờ trình"], ["Ký hợp đồng", "Trong 20 ngày kể từ ngày công khai kết quả"]], [.45, .55])],
        "tc": [
            h1(title["tc"]), h2("Mục 1. Trình tự đánh giá"),
            table(["Bước", "Nội dung", "Phương pháp", "Kết quả"], [
                ["1", "Kiểm tra tính hợp lệ của hồ sơ", "Đạt, không đạt", "Hồ sơ hợp lệ được đánh giá ở bước 2"],
                ["2", "Đánh giá năng lực và kinh nghiệm", "Đạt, không đạt", "Đạt mọi tiêu chí thì sang bước 3"],
                ["3", "Đánh giá về kỹ thuật", "Đạt, không đạt", "Đạt mọi tiêu chí chính thì sang bước 4"],
                ["4", "Đánh giá về giá", "Giá thấp nhất", "Xếp hạng nhà thầu"]], [.09, .36, .22, .33]),
            p("1.1. Nhà thầu không đạt một tiêu chí bắt buộc bất kỳ ở bước 1, 2 hoặc 3 thì hồ sơ bị loại và không được xem xét ở bước tiếp theo."),
            p("1.2. Tiêu chí ghi “ưu tiên” hoặc “khuyến khích” chỉ dùng để so sánh khi các hồ sơ ngang nhau, không dùng để loại."),
            p("1.3. Việc đánh giá căn cứ vào thông tin kê khai, tệp đính kèm và tài liệu làm rõ. Tổ chuyên gia đối chiếu bản gốc với nhà thầu xếp hạng thứ nhất."),
            h2("Mục 2. Sai lệch và sửa lỗi"),
            p("2.1. Sai lệch không cơ bản được chấp nhận khi không ảnh hưởng đến phạm vi, chất lượng hoặc quyền của bên mời thầu."),
            p("2.2. Lỗi số học được sửa theo nguyên tắc lấy đơn giá làm cơ sở; khối lượng chào thiếu được bổ sung bằng đơn giá cao nhất trong các hồ sơ vượt qua bước kỹ thuật.")],
        "legal": [
            h2("Mục 3. Tư cách hợp lệ của nhà thầu"),
            p("Nhà thầu độc lập hoặc từng thành viên liên danh được đánh giá đạt khi đáp ứng toàn bộ nội dung sau:"),
            *items(Q["legal"] + ".", "Hạch toán tài chính độc lập.", "Không đang trong quá trình giải thể, không lâm vào tình trạng mất khả năng thanh toán theo pháp luật về phá sản.",
                   "Bảo đảm cạnh tranh trong đấu thầu theo Mục 4.", "Không đang trong thời gian bị cấm tham dự thầu.", "Đã đăng ký tài khoản trên hệ thống mạng đấu thầu và đang hoạt động."),
            h2("Tài liệu chứng minh"),
            table(["STT", "Tài liệu", "Hình thức"], [
                ["1", "Giấy chứng nhận do cơ quan đăng ký kinh doanh cấp, bản thay đổi gần nhất.", "Bản chụp, đọc rõ toàn bộ nội dung"],
                ["2", "Điều lệ hoặc quyết định thành lập, đối với đơn vị không phải doanh nghiệp.", "Bản chụp"],
                ["3", "Cam kết không vi phạm quy định về cạnh tranh, theo Mẫu số 01.", "Kê khai trực tuyến"]], [.09, .6, .31]),
            p("Ngành nghề kinh doanh cần phù hợp với việc cung cấp máy tính, thiết bị ngoại vi hoặc phần mềm. Trường hợp thông tin trên giấy khác với cơ sở dữ liệu quốc gia, tổ chuyên gia sử dụng thông tin trên cơ sở dữ liệu quốc gia.")],
        "jv": [
            h2("Mục 3a. Nhà thầu liên danh và nhà thầu phụ"),
            p("3a.1. Các thành viên liên danh ký thỏa thuận liên danh, nêu rõ người đứng đầu, phần việc và tỷ lệ giá trị của từng thành viên."),
            p("3a.2. Năng lực của liên danh là tổng năng lực các thành viên. Riêng từng thành viên đáp ứng tiêu chí tương ứng với phần việc đảm nhận."),
            table(["Nội dung", "Nhà thầu độc lập", "Tổng các thành viên", "Từng thành viên"], [
                ["Tư cách hợp lệ", "Đáp ứng", "Không áp dụng", "Đáp ứng"], ["Năng lực tài chính", "Đáp ứng", "Đáp ứng", "Theo tỷ lệ phần việc"],
                ["Kinh nghiệm", "Đáp ứng", "Đáp ứng", "Theo tỷ lệ phần việc"], ["Hệ thống quản lý", "Đáp ứng", "Không áp dụng", "Thành viên cung cấp thiết bị đáp ứng"]], [.25, .23, .25, .27]),
            p("3a.3. Nhà thầu phụ chỉ thực hiện phần việc nêu tại đề xuất. Việc sử dụng nhà thầu phụ không làm thay đổi trách nhiệm của nhà thầu chính."),
            p("3a.4. Thành viên rút khỏi liên danh sau thời điểm đóng thầu thì liên danh bị loại, trừ trường hợp bất khả kháng được bên mời thầu chấp thuận bằng văn bản."),
            p("3a.5. Một nhà thầu chỉ tham gia một hồ sơ, với tư cách độc lập hoặc thành viên của một liên danh.")],
        "conflict": [
            h2("Mục 4. Bảo đảm cạnh tranh trong đấu thầu"),
            p("4.1. Nhà thầu độc lập về pháp lý và tài chính với bên mời thầu, chủ đầu tư, đơn vị tư vấn lập hồ sơ mời thầu, đơn vị tư vấn đánh giá và đơn vị thẩm định."),
            p("4.2. Nhà thầu được coi là độc lập khi đáp ứng đồng thời các điều kiện:"),
            *items("Không cùng thuộc một cơ quan hoặc tổ chức trực tiếp quản lý.", "Bên mời thầu không nắm trên 30% vốn góp của nhà thầu.",
                   "Nhà thầu không nắm trên 20% vốn góp của nhau khi cùng dự thầu trong đấu thầu hạn chế.", "Không cùng một tổ chức, cá nhân nắm trên 20% vốn góp của mỗi bên."),
            p("4.3. Nhà thầu kê khai cơ cấu vốn góp tại Mẫu số 01 và chịu trách nhiệm về nội dung kê khai."),
            h2("Mục 5. Uy tín trong thực hiện nghĩa vụ"),
            p("5.1. Từ ngày 01 tháng 01 năm 2024 đến thời điểm đóng thầu, nhà thầu không bỏ dở việc thực hiện gói thầu nào do lỗi của mình."),
            p("5.2. Trường hợp đang tranh chấp hoặc kiện tụng, tổng giá trị tranh chấp không vượt quá 50% giá trị tài sản ròng của nhà thầu."),
            p("5.3. Nhà thầu đã hoàn thành nghĩa vụ thuế của năm tài chính gần nhất so với thời điểm đóng thầu.")],
        "valid": [
            h2("Mục 6. Kiểm tra tính hợp lệ của hồ sơ dự thầu"),
            table(["STT", "Nội dung kiểm tra", "Đạt khi"], [
                ["1", "Đơn dự thầu", "Ký, đóng dấu hợp lệ; tiến độ và giá trị ghi cụ thể, bằng số và bằng chữ."],
                ["2", "Hiệu lực hồ sơ", "Đáp ứng CDNT 9.1."], ["3", "Bảo đảm dự thầu", f"Giá trị {t['bond']} VND, đơn vị thụ hưởng là bên mời thầu, không kèm điều kiện bất lợi."],
                ["4", "Thỏa thuận liên danh", "Đại diện hợp pháp của từng thành viên ký tên, phân chia công việc trùng với bảng giá."],
                ["5", "Tên nhà thầu", "Không đứng tên ở hai hồ sơ trở lên với tư cách nhà thầu chính."], ["6", "Bảng giá", "Đủ danh mục theo Chương V."]], [.09, .3, .61]),
            p("6.1. Người ký đơn dự thầu là đại diện theo pháp luật hoặc người được giao quyền bằng văn bản hợp lệ."),
            p("6.2. Chữ ký số trên hệ thống được công nhận tương đương chữ ký và con dấu."),
            p("6.3. Hồ sơ đạt cả 06 nội dung nêu trên được chuyển sang đánh giá năng lực và kinh nghiệm.")],
        "uq": [
            h2("Mục 5a. Tài liệu của nhà sản xuất"),
            p("Hàng hóa chào thầu thuộc nhóm thiết bị cần dịch vụ kỹ thuật chính hãng. Nhà thầu đáp ứng nội dung sau:"),
            *items(Q["uq"] + ".", "Bản dịch tiếng Việt đi kèm khi văn bản gốc bằng tiếng nước ngoài."),
            h2("Nội dung của văn bản"),
            table(["Thông tin", "Yêu cầu"], [
                ["Bên phát hành", "Hãng sản xuất, văn phòng đại diện hoặc nhà phân phối chính thức tại Việt Nam."],
                ["Bên nhận", "Tên nhà thầu hoặc tên thành viên liên danh cung cấp thiết bị."], ["Phạm vi", "Ghi rõ tên hàng hóa, ký mã hiệu và tên gói thầu hoặc phạm vi chung."],
                ["Thời hạn", "Bao trùm thời điểm đóng thầu và thời gian giao hàng."]], [.25, .75]),
            p("Trường hợp nhà thầu đồng thời là nhà sản xuất, tài liệu này được thay bằng bản tự công bố. Văn bản chưa kèm theo hồ sơ được bổ sung trong thời gian làm rõ, tối đa 03 ngày làm việc.")],
        "iso9": [
            h2("Mục 7. Hệ thống quản lý chất lượng"),
            p("Nhà thầu áp dụng hệ thống quản lý chất lượng cho hoạt động cung cấp và lắp đặt thiết bị. Tiêu chí đánh giá:"),
            *items(Q["iso9"] + "."),
            table(["Nội dung kiểm tra", "Cách kiểm tra"], [
                ["Tên đơn vị được chứng nhận", "Trùng với tên nhà thầu hoặc thành viên liên danh cung cấp thiết bị."],
                ["Phạm vi chứng nhận", "Bao gồm kinh doanh, cung cấp hoặc bảo trì thiết bị công nghệ thông tin."],
                ["Tổ chức chứng nhận", "Được công nhận hoạt động tại Việt Nam hoặc thuộc hệ thống thừa nhận quốc tế."], ["Ngày hết hạn", f"Không sớm hơn ngày {t['close']}."]], [.35, .65]),
            p("7.1. Tổ chuyên gia tra cứu số chứng nhận trên trang của tổ chức cấp. Chứng nhận bị đình chỉ hoặc thu hồi được coi là không đáp ứng."),
            p("7.2. Đối với chứng nhận đang trong thời gian đánh giá lại, nhà thầu gửi kèm xác nhận của tổ chức chứng nhận về việc duy trì."),
            p("7.3. Đơn vị cung cấp phần mềm trong liên danh không áp dụng tiêu chí này.")],
        "env": [
            h2("Mục 7a. Trách nhiệm môi trường và an toàn lao động"),
            p("7a.1. Nhà thầu thu gom toàn bộ vật liệu đóng gói sau khi lắp đặt và xử lý theo quy định về chất thải."),
            p("7a.2. Thiết bị cũ được bàn giao lại cho bộ phận quản lý tài sản. Nhà thầu không tự ý tháo dỡ hoặc mang ra khỏi nơi sử dụng."),
            table(["Nội dung", "Cam kết của nhà thầu"], [
                ["Pin và linh kiện hỏng", "Thu hồi, chuyển cho đơn vị xử lý chất thải nguy hại."], ["Làm việc trên cao, điện", "Người thực hiện đã được huấn luyện an toàn."],
                ["Ngoài giờ hành chính", "Báo trước 01 ngày, làm việc khi được chấp thuận."], ["Phòng cháy", "Không để vật liệu dễ cháy tại lối thoát hiểm."]], [.34, .66]),
            p("7a.3. Nội dung cam kết được thể hiện trong đề xuất kỹ thuật, dùng để đánh giá giải pháp giao hàng và lắp đặt.")],
        "iso27": [
            h2("Mục 7a. Hệ thống quản lý an toàn thông tin"),
            p("Thiết bị được cài đặt sẵn phần mềm và kết nối vào mạng nội bộ của bên mời thầu, vì vậy nhà thầu chứng minh năng lực quản lý an toàn thông tin. Tiêu chí đánh giá:"),
            *items(Q["iso27"] + "."),
            p(f"7a.1. Ngày hết hạn ghi trên chứng nhận không sớm hơn ngày {t['close']}. Chứng nhận hết hạn trước ngày này được đánh giá không đạt, kể cả khi nhà thầu đang làm thủ tục gia hạn."),
            p("7a.2. Phạm vi áp dụng bao gồm hoạt động cung cấp, cài đặt hoặc bảo trì thiết bị công nghệ thông tin."),
            h2("Cam kết bảo mật khi triển khai"),
            table(["STT", "Nội dung cam kết"], [
                ["1", "Không sao chép, lưu giữ dữ liệu của bên mời thầu trên thiết bị của nhà thầu."], ["2", "Nhân sự ra vào phòng máy theo danh sách đã duyệt, đeo thẻ và chịu giám sát."],
                ["3", "Xóa tài khoản cài đặt tạm thời trước khi bàn giao."], ["4", "Báo sự cố an toàn thông tin trong 24 giờ kể từ khi phát hiện."]], [.09, .91])],
        "staff": [
            h2("Mục 10a. Nhân sự chủ chốt"),
            table(["STT", "Vị trí", "Số lượng", "Trình độ và kinh nghiệm"], [
                ["1", "Quản lý triển khai", "01", "Đại học trở lên, 05 năm công tác, đã quản lý 02 dự án cung cấp thiết bị."],
                ["2", "Kỹ thuật trưởng", "01", "Đại học ngành công nghệ thông tin hoặc điện tử, 05 năm công tác."],
                ["3", "Kỹ thuật viên lắp đặt", "04", "Cao đẳng trở lên, 02 năm công tác."], ["4", "Cán bộ hỗ trợ người dùng", "02", "Cao đẳng trở lên, đã làm công việc hỗ trợ kỹ thuật."]], [.08, .27, .14, .51]),
            p("10a.1. Nhà thầu kê khai lý lịch theo Mẫu số 08, kèm bản chụp bằng cấp và hợp đồng lao động hoặc văn bản thỏa thuận huy động."),
            p("10a.2. Nhân sự kê khai không trung thực thì không được thay thế và hồ sơ bị đánh giá là gian lận."),
            p("10a.3. Khi nhân sự không đáp ứng, nhà thầu được thay thế một lần trong thời gian làm rõ, với người có trình độ tương đương hoặc cao hơn."),
            p("10a.4. Thời gian công tác tính từ ngày ghi trên bằng tốt nghiệp đến thời điểm đóng thầu.")],
        "overview": [
            h2("Mục 8. Tiêu chuẩn đánh giá về năng lực và kinh nghiệm"),
            p("Các tiêu chí của mục này được đánh giá theo phương pháp đạt, không đạt. Chi tiết từng tiêu chí nêu tại các trang tiếp theo."),
            table(["Nhóm", "Nội dung", "Biểu mẫu kê khai"], [
                ["Lịch sử thực hiện", "Không bỏ dở việc thực hiện gói thầu do lỗi của nhà thầu.", "Mẫu số 04"], ["Nghĩa vụ thuế", "Hoàn thành nghĩa vụ kê khai và nộp thuế năm gần nhất.", "Kê khai trên hệ thống"],
                ["Tài chính", "Tình hình tài chính và quy mô hoạt động các năm 2023, 2024, 2025.", "Mẫu số 05"], ["Kinh nghiệm", "Số lượng và quy mô phần việc đã thực hiện.", "Mẫu số 05A"],
                ["Nhân sự", "Vị trí chủ chốt tham gia gói thầu.", "Mẫu số 08"], ["Dịch vụ sau bán hàng", "Năng lực thực hiện trách nhiệm sau bàn giao.", "Mẫu số 09"]], [.24, .5, .26]),
            p("8.1. Đối với số liệu ghi bằng ngoại tệ, nhà thầu quy đổi theo tỷ giá bán ra của Ngân hàng Ngoại thương tại ngày 31 tháng 12 của năm tương ứng."),
            p("8.2. Năng lực của công ty mẹ, công ty con hoặc công ty liên kết không được tính cho nhà thầu, trừ khi các đơn vị này là thành viên liên danh hoặc nhà thầu phụ."),
            p("8.3. Nhà thầu chỉ cần kê khai số liệu một lần trên hồ sơ năng lực; tổ chuyên gia trích xuất trực tiếp từ hệ thống tại thời điểm đóng thầu.")],
        "finance": [
            h2("Mục 9. Năng lực tài chính"), p("9.1. Tiêu chí về tài chính:"),
            *items(Q["bctc"] + ".", Q["revenue"].format(t["revenue"]) + "."),
            p("9.2. Các năm xem xét là 2023, 2024 và 2025. Nhà thầu thành lập chưa đủ 3 năm kê khai theo số năm hoạt động thực tế."),
            table(["Chỉ tiêu", "Cách tính", "Mức đánh giá"], [
                ["Giá trị tài sản ròng", "Tổng tài sản trừ tổng nợ, tại ngày 31/12/2025.", "Lớn hơn 0"], ["Quy mô hoạt động", "Trung bình cộng của các năm xem xét, không gồm thuế giá trị gia tăng.", f"Từ {t['revenue']} tỷ VND trở lên"],
                ["Khả năng thanh toán", "Tài sản ngắn hạn chia nợ ngắn hạn.", "Dùng để tham khảo"]], [.27, .47, .26]),
            p("9.3. Tài liệu kèm theo là một trong các loại sau: bản đã được kiểm toán, biên bản quyết toán thuế, hoặc tờ khai điện tử kèm xác nhận của cơ quan thuế."),
            p("9.4. Số liệu lấy theo báo cáo của nhà thầu độc lập hoặc của từng thành viên liên danh; không sử dụng số liệu hợp nhất của tập đoàn.")],
        "finance2": [
            h2("Mục 9 (tiếp theo). Nguồn lực tài chính cho gói thầu"),
            p(f"9.5. Nhà thầu chứng minh khả năng tiếp cận nguồn vốn để thực hiện gói thầu bằng tài sản có khả năng thanh khoản cao hoặc cam kết tín dụng, tương đương 20% giá gói thầu {vnd} VND."),
            p("9.6. Cam kết tín dụng ghi tên gói thầu, hạn mức và thời hạn cấp; do ngân hàng hoặc chi nhánh ngân hàng hoạt động hợp pháp tại Việt Nam phát hành."),
            h2("Ví dụ về cách tính"),
            table(["Năm", "Số liệu ví dụ (tỷ VND)", "Ghi chú"], [
                ["2023", "38", "Ví dụ minh họa, không phải số liệu của nhà thầu nào"], ["2024", "44", "Như trên"], ["2025", "53", "Như trên"], ["Trung bình", "45", "Lấy tổng ba năm chia cho 3"]], [.2, .32, .48]),
            p("9.7. Tổ chuyên gia làm tròn đến một chữ số thập phân. Trường hợp chênh lệch giữa số kê khai và tài liệu đính kèm, số trên tài liệu được sử dụng."),
            p("9.8. Nhà thầu liên danh cộng số liệu của các thành viên; mỗi thành viên đáp ứng theo tỷ lệ giá trị công việc đảm nhận trong thỏa thuận.")],
        "contract": [
            h2("Mục 10. Kinh nghiệm thực hiện"), p("10.1. Tiêu chí về kinh nghiệm:"), *items(Q["contract"].format(t["contract"]) + "."),
            p("10.2. Thời gian xem xét: từ ngày 01 tháng 01 năm 2023 đến thời điểm đóng thầu. Nhà thầu tham gia với tư cách nhà thầu chính, thành viên liên danh hoặc nhà thầu phụ."),
            table(["Tiêu chí tương tự", "Diễn giải"], [
                ["Về tính chất", "Cung cấp máy tính xách tay, máy tính để bàn, máy trạm hoặc thiết bị công nghệ thông tin cùng nhóm."],
                ["Về quy mô", f"Phần việc cung cấp hàng hóa đạt từ {t['contract']} tỷ VND trở lên, tính trên một văn bản ký kết."], ["Về mức độ hoàn thành", "Đã nghiệm thu bàn giao, hoặc đạt từ 80% khối lượng."]], [.3, .7]),
            p("10.3. Tài liệu chứng minh gồm bản chụp văn bản ký kết, phụ lục, biên bản nghiệm thu và hóa đơn giá trị gia tăng."),
            p("10.4. Đối với phần việc thực hiện trong liên danh, chỉ tính giá trị do nhà thầu trực tiếp đảm nhận."),
            p("10.5. Bên mời thầu được quyền liên hệ đơn vị sử dụng để xác minh. Thông tin không xác minh được thì không được tính.")],
        "tech": [
            h2("Mục 11. Tiêu chuẩn đánh giá về kỹ thuật"),
            table(["STT", "Tiêu chí", "Mức đạt", "Loại"], [
                ["1", "Đặc tính, thông số hàng hóa", "Đáp ứng bảng thông số chính tại Chương V.", "Chính"], ["2", "Nguồn gốc, xuất xứ", "Ghi rõ ký mã hiệu, nhãn hiệu, hãng và nước sản xuất.", "Chính"],
                ["3", "Giải pháp giao hàng, lắp đặt", "Kế hoạch hợp lý, phù hợp địa điểm sử dụng.", "Chính"], ["4", "Tiến độ", f"Không vượt quá {t['days']} ngày.", "Chính"],
                ["5", "Dịch vụ sau bán hàng", "Đáp ứng quy định về dịch vụ tại Chương V.", "Chính"], ["6", "Đào tạo người dùng", "Kế hoạch, tài liệu và số buổi rõ ràng.", "Không chính"]], [.08, .3, .44, .18]),
            p("11.1. Hồ sơ đạt về kỹ thuật khi mọi tiêu chí chính được đánh giá đạt và không quá 01 tiêu chí không chính bị đánh giá chấp nhận được."),
            p("11.2. Hàng hóa chào thầu có thông số cao hơn được đánh giá là đáp ứng. Không cộng điểm giá cho thông số vượt trội."),
            p("11.3. Khi tài liệu kỹ thuật của hãng khác với bảng tuyên bố của nhà thầu, tài liệu của hãng được sử dụng."),
            p("11.4. Nhà thầu có thể được mời trình diễn sản phẩm mẫu trong 05 ngày làm việc kể từ ngày nhận thông báo.")],
        "price": [
            h2("Mục 12. Đánh giá về giá"),
            *items("Bước 1. Xác định giá dự thầu ghi trong đơn.", "Bước 2. Sửa lỗi số học theo Mục 2.", "Bước 3. Hiệu chỉnh sai lệch thừa, thiếu.", "Bước 4. Trừ giá trị giảm giá, nếu nêu trong đơn.", "Bước 5. Cộng giá trị ưu đãi theo quy định hiện hành.", "Bước 6. Xếp hạng, hồ sơ giá thấp nhất xếp thứ nhất."),
            h2("Mục 13. Điều kiện được xem xét trúng thầu"),
            *items("Hồ sơ hợp lệ, đáp ứng năng lực, kinh nghiệm và kỹ thuật.", "Sai lệch thiếu không quá 10% giá dự thầu.", f"Giá đề nghị trúng thầu không vượt giá gói thầu {vnd} VND."),
            h2("Mục 14. Hủy thầu"),
            p("14.1. Bên mời thầu hủy thầu khi mọi hồ sơ không đáp ứng yêu cầu, khi thay đổi mục tiêu hoặc phạm vi mua sắm, hoặc khi phát hiện vi phạm làm sai lệch kết quả."),
            p("14.2. Thông báo hủy thầu nêu rõ lý do và được đăng trên hệ thống. Bảo đảm dự thầu được hoàn trả trong 05 ngày làm việc."),
            h2("Mục 15. Giải quyết kiến nghị"),
            p("15.1. Nhà thầu gửi kiến nghị về kết quả trong 10 ngày kể từ ngày kết quả được công khai. Bên mời thầu trả lời trong 07 ngày làm việc.")],
        "form": [
            h1(title["form"]), h2("Mẫu số 01. Đơn dự thầu"),
            p("Ngày ..... tháng ..... năm ....."), p(f"Kính gửi: {t['buyer']}"),
            p(f"Sau khi nghiên cứu hồ sơ mời thầu, chúng tôi, .............................. , cam kết thực hiện gói thầu “{t['name']}” với tổng số tiền là .................... VND (bằng chữ: ..............................)."),
            p("Thời gian thực hiện là ........ ngày. Hồ sơ này giữ hiệu lực trong ........ ngày kể từ ngày đóng thầu."),
            p("Chúng tôi cam kết: chỉ tham gia một hồ sơ với tư cách nhà thầu chính; không đang giải thể; không vi phạm quy định về cạnh tranh; thông tin kê khai là trung thực."),
            Paragraph("Đại diện hợp pháp của nhà thầu<br/><i>(Ghi tên, chức danh, ký tên và đóng dấu)</i>", MID),
            h2("Mẫu số 06. Bảng giá dự thầu"),
            table(["STT", "Danh mục hàng hóa", "Số lượng", "Đơn vị", "Đơn giá", "Thành tiền"], [r + ["", ""] for r in goods], [.08, .38, .12, .14, .13, .15]),
            h2("Danh mục biểu mẫu khác"),
            p("Mẫu số 02 (thỏa thuận liên danh), 03 (thư bảo lãnh), 04 (lịch sử thực hiện), 05 và 05A (năng lực), 07 (xuất xứ), 08 (nhân sự), 09 (dịch vụ sau bán hàng) được cung cấp dạng tệp trên hệ thống.")],
        "scope": [
            h1(title["scope"]), h2("Mục 1. Giới thiệu chung"),
            p(f"Gói thầu “{t['name']}” nhằm phục vụ “{t['project']}”. Hàng hóa mới 100%, chưa qua sử dụng, sản xuất từ năm 2026 trở lại đây, nguyên đai nguyên kiện."),
            h2("Mục 2. Phạm vi cung cấp"),
            table(["STT", "Danh mục hàng hóa", "Số lượng", "Đơn vị"], goods, [.1, .56, .16, .18]),
            h2("Mục 3. Dịch vụ liên quan"),
            table(["STT", "Dịch vụ", "Khối lượng"], [
                ["1", "Vận chuyển, bốc xếp đến từng phòng sử dụng", "Toàn bộ thiết bị"], ["2", "Lắp đặt, cài hệ điều hành và phần mềm theo danh sách", "Toàn bộ thiết bị"],
                ["3", "Dán mã tài sản và lập danh sách số sê-ri", "Toàn bộ thiết bị"], ["4", "Hướng dẫn người dùng và quản trị viên", "04 buổi"]], [.1, .6, .3]),
            p("Nhãn hiệu nêu trong hồ sơ, nếu xuất hiện, chỉ mang tính minh họa cho tiêu chuẩn chất lượng. Nhà thầu chào hàng hóa tương đương hoặc tốt hơn.")],
        "deliver": [
            h2("Mục 5. Tiến độ và địa điểm giao hàng"),
            table(["Đợt", "Nội dung", "Thời hạn kể từ ngày ký"], [
                ["1", "Giao mẫu thử và chốt bộ cài đặt chuẩn", "10 ngày"], ["2", "Giao 50% số lượng thiết bị chính", f"{t['days'] // 2} ngày"], ["3", "Giao phần còn lại, lắp đặt và hướng dẫn", f"{t['days']} ngày"]], [.1, .6, .3]),
            p(f"5.1. Địa điểm giao hàng: {t['place']}, {t['buyer']}."),
            p("5.2. Thời gian giao trong giờ hành chính. Nhà thầu thông báo trước 03 ngày làm việc và gửi danh sách phương tiện, nhân sự."),
            p("5.3. Nhà thầu chịu rủi ro về mất mát, hư hỏng cho đến khi biên bản bàn giao được ký."),
            h2("Mục 6. Chậm tiến độ"),
            p("6.1. Khi thấy khả năng chậm, nhà thầu báo bằng văn bản nêu rõ nguyên nhân, thời gian dự kiến và biện pháp khắc phục."),
            p("6.2. Bên mời thầu xem xét gia hạn khi nguyên nhân là bất khả kháng hoặc do mặt bằng lắp đặt chưa sẵn sàng.")],
        "spec": [
            h2("Mục 4. Yêu cầu về kỹ thuật"), p(f"4.1. Thông số chính của {t['goods'][0][0].lower()}, dùng để đánh giá đạt hoặc không đạt:"),
            Paragraph(f"• {Q['ram'].format(t['ram'])}.", ITEM), Paragraph(ssd + ".", ITEM),
            p("4.2. Cấu hình tham khảo, dùng để hiểu nhu cầu sử dụng, không dùng để loại hồ sơ:"),
            table(["Hạng mục", "Cấu hình tham khảo"], [
                ["Bộ xử lý", t["cpu"]], ["Màn hình", t["screen"]], ["Đồ họa", "Tích hợp hoặc rời, hỗ trợ xuất hình qua HDMI và USB-C"], ["Kết nối không dây", "Wi-Fi 6, Bluetooth 5.2"],
                ["Cổng giao tiếp", "02 USB-A, 02 USB-C, 01 HDMI, 01 cổng âm thanh"], ["Camera, micro", "720p, nắp che vật lý"], ["Bảo mật phần cứng", "TPM 2.0, vân tay hoặc nhận diện khuôn mặt"],
                ["Hệ điều hành", "Bản quyền, 64 bit, cài sẵn"], ["Trọng lượng", "Phù hợp với nhóm sản phẩm chào thầu"]], [.3, .7]),
            p("4.3. Nhà thầu lập bảng tuyên bố đáp ứng, dẫn chiếu số trang trong tài liệu kỹ thuật của hãng cho từng thông số chính.")],
        "spec2": [
            h2("Mục 4 (tiếp theo). Yêu cầu chung về hàng hóa"),
            *(items(Q["energy"] + ".") if t.get("energy") else []),
            p("4.4. Bàn phím, bộ nguồn và phụ kiện đồng bộ theo máy, cùng hãng hoặc được hãng công bố tương thích."),
            p("4.5. Thiết bị hoạt động bình thường ở nhiệt độ 5–35 °C và độ ẩm 20–80%, không ngưng tụ."),
            table(["Danh mục", "Mô tả yêu cầu"], [[name, {0: "Theo mục 4.1 và 4.2, đồng nhất một ký mã hiệu cho toàn bộ số lượng."}.get(n, "Mới 100%, tương thích với thiết bị chính, kèm tài liệu hướng dẫn tiếng Việt.")] for n, (name, *_) in enumerate(t["goods"])], [.42, .58]),
            p("4.6. Phần mềm kèm theo hợp pháp, bản quyền đứng tên đơn vị sử dụng, được cập nhật bản vá trong suốt thời hạn sử dụng."),
            p("4.7. Trường hợp model chào thầu ngừng sản xuất, nhà thầu thay bằng model tương đương hoặc cao hơn, không tăng giá, sau khi được chấp thuận bằng văn bản."),
            p("4.8. Hàng hóa nhập khẩu kèm bản chụp chứng nhận xuất xứ và chứng nhận chất lượng khi bàn giao.")],
        "accept": [
            h2("Mục 7. Kiểm tra và thử nghiệm"),
            table(["Giai đoạn", "Nội dung", "Tỷ lệ kiểm tra"], [
                ["Trước khi giao", "Đối chiếu ký mã hiệu và cấu hình với bộ mẫu đã duyệt.", "Mẫu thử"], ["Khi giao", "Kiểm đếm, tình trạng bao bì, số sê-ri.", "100%"],
                ["Sau lắp đặt", "Khởi động, đọc cấu hình bằng phần mềm, kiểm tra kết nối mạng.", "100%"], ["Chạy thử", "Vận hành liên tục 24 giờ.", "5%, chọn ngẫu nhiên"]], [.22, .54, .24]),
            p("7.1. Chi phí kiểm tra, thử nghiệm do nhà thầu chịu. Bên mời thầu bố trí điện, mạng và mặt bằng."),
            p("7.2. Thiết bị không đạt được đổi mới trong 07 ngày. Khi tỷ lệ không đạt vượt 3% ở lần kiểm tra sau lắp đặt, toàn bộ lô được kiểm tra lại."),
            p("7.3. Biên bản nghiệm thu gồm: danh sách số sê-ri, kết quả kiểm tra, tài liệu bàn giao, danh sách người đã được hướng dẫn."),
            h2("Tài liệu bàn giao"),
            *items("Hướng dẫn sử dụng bằng tiếng Việt, bản in và bản điện tử.", "Chứng nhận xuất xứ, chứng nhận chất lượng, đối với hàng nhập khẩu.", "Bộ cài đặt chuẩn và khóa bản quyền phần mềm.")],
        "pack": [
            h2("Mục 8. Đóng gói, đào tạo và chuyển giao"),
            p("8.1. Bao bì chống ẩm, chống va đập, ghi rõ tên hàng, số lượng và nơi nhận. Nhà thầu thu gom bao bì sau khi lắp đặt."),
            p("8.2. Nhà thầu tổ chức hướng dẫn tại nơi sử dụng theo kế hoạch dưới đây."),
            table(["Buổi", "Đối tượng", "Nội dung"], [
                ["1", "Quản trị viên", "Bộ cài đặt chuẩn, khôi phục hệ thống, quản lý bản quyền."], ["2", "Quản trị viên", "Chẩn đoán lỗi thường gặp, quy trình báo hỏng."],
                ["3", "Người dùng", "Sử dụng thiết bị, thiết lập bảo mật, sao lưu dữ liệu."], ["4", "Người dùng", "Thực hành và giải đáp."]], [.12, .26, .62]),
            p("8.3. Tài liệu đào tạo được gửi trước 05 ngày. Nhà thầu chịu chi phí giảng viên và tài liệu."),
            p("8.4. Dữ liệu trên thiết bị thử nghiệm được xóa an toàn trước khi trả lại nhà thầu."),
            p("8.5. Nhà thầu cử đầu mối trực tại nơi sử dụng trong 05 ngày làm việc đầu tiên sau bàn giao.")],
        "warranty": [
            h2("Mục 9. Dịch vụ sau bán hàng"), p("9.1. Tiêu chí đánh giá:"), *items(Q["warranty"].format(t["warranty"]) + "."),
            p("9.2. Thời gian nêu trên tính từ ngày ký biên bản nghiệm thu, áp dụng cho thân máy, bộ nguồn và pin theo chính sách của hãng."),
            table(["Mức sự cố", "Phản hồi", "Khắc phục"], [
                ["Thiết bị không sử dụng được", "Trong 04 giờ làm việc", "Trong 02 ngày làm việc, hoặc cho mượn máy tương đương"], ["Lỗi một phần chức năng", "Trong 08 giờ làm việc", "Trong 05 ngày làm việc"],
                ["Hướng dẫn sử dụng", "Trong 01 ngày làm việc", "Qua điện thoại hoặc điều khiển từ xa"]], [.34, .26, .4]),
            p("9.3. Nhà thầu công bố số điện thoại và thư điện tử tiếp nhận sự cố, hoạt động từ 08 giờ đến 17 giờ các ngày làm việc."),
            p("9.4. Ổ lưu trữ hỏng được giữ lại tại đơn vị sử dụng để hủy theo quy trình an toàn dữ liệu, không thu thêm chi phí."),
            p("9.5. Linh kiện thay thế là hàng mới, chính hãng. Thiết bị hỏng cùng một lỗi quá 03 lần được đổi mới."),
            p("9.6. Chi phí vận chuyển trong thời gian này do nhà thầu chịu.")],
        "special": [
            h1(title["special"]),
            table(["Điều khoản", "Nội dung"], [
                ["Loại hợp đồng", "Trọn gói, giá không thay đổi trong suốt thời gian thực hiện."], ["Hồ sơ hợp đồng", "Văn bản hợp đồng, phụ lục, quyết định trúng thầu, hồ sơ dự thầu, hồ sơ mời thầu, theo thứ tự ưu tiên này."],
                ["Bảo đảm thực hiện", "3% giá trị, gửi trong 10 ngày kể từ ngày ký."], ["Tạm ứng", "30% giá trị, sau khi bên mua nhận bảo lãnh tạm ứng tương đương."],
                ["Thanh toán", "65% trong 20 ngày sau nghiệm thu; 5% còn lại sau khi nhà thầu gửi bảo lãnh cho nghĩa vụ sau bán hàng."],
                ["Phạt chậm giao hàng", "0,1% giá trị phần chậm cho mỗi ngày, tổng mức không vượt 8%."], ["Bất khả kháng", "Bên bị ảnh hưởng thông báo trong 07 ngày kể từ khi sự kiện xảy ra."],
                ["Chấm dứt", "Áp dụng khi một bên vi phạm cơ bản và không khắc phục trong 14 ngày kể từ ngày nhận thông báo."], ["Giải quyết tranh chấp", "Thương lượng trong 30 ngày, sau đó đưa ra tòa án nơi bên mua đặt trụ sở."]], [.26, .74]),
            p("Những nội dung không nêu tại bảng này thực hiện theo quy định của pháp luật dân sự, thương mại và đấu thầu hiện hành.")],
        "agreement": [
            h1(title["agreement"]), Paragraph("<b>Hợp đồng mua bán hàng hóa</b><br/>Số: ........ /2027/HĐMB", MID),
            p("Hôm nay, ngày ..... tháng ..... năm 2027, tại ........................................, chúng tôi gồm:"),
            p(f"Bên A: {t['buyer']}. Đại diện: .............................. Chức vụ: ...................."), p("Bên B: .............................. Mã số thuế: .................... Đại diện: ...................."),
            h2("Điều 1. Đối tượng"), p(f"Bên B cung cấp cho Bên A hàng hóa thuộc gói thầu “{t['name']}”, chi tiết tại phụ lục danh mục."),
            h2("Điều 2. Giá trị và thanh toán"), p("Tổng giá trị là .................... VND, đã gồm thuế. Phương thức thanh toán theo điều kiện của hợp đồng."),
            h2("Điều 3. Thời gian và địa điểm"), p(f"Bên B hoàn thành trong {t['days']} ngày kể từ ngày ký, tại {t['place'][0].lower() + t['place'][1:]}."),
            h2("Điều 4. Trách nhiệm của các bên"), p("Bên A bố trí mặt bằng, nghiệm thu và thanh toán đúng hạn. Bên B giao hàng đúng chủng loại, số lượng, chất lượng và tiến độ đã cam kết."),
            h2("Điều 5. Hiệu lực"), p("Hợp đồng được lập thành 06 bản, mỗi bên giữ 03 bản, giá trị như nhau, và chấm dứt khi hai bên thanh lý."),
            table(["Đại diện Bên A", "Đại diện Bên B"], [["(Ký tên, đóng dấu)<br/><br/><br/>", "(Ký tên, đóng dấu)<br/><br/><br/>"]], [.5, .5])],
    }
    return [parts[key] for key in order]


def expected_quotes(t: dict) -> list[tuple]:
    """(thuộc tính, ngưỡng, bắt buộc, trang, câu gốc) theo thứ tự xuất hiện."""
    page = lambda key: t["order"].split().index(key) + 1
    has = t["order"].split()
    rows = [("business_registration", None, True, page("legal"), Q["legal"]), ("iso_9001", None, True, page("iso9"), Q["iso9"]),
            ("financial_report", None, True, page("finance"), Q["bctc"]), ("annual_revenue", t["revenue"], True, page("finance"), Q["revenue"].format(t["revenue"])),
            ("similar_contract", t["contract"], True, page("contract"), Q["contract"].format(t["contract"])), ("ram", t["ram"], True, page("spec"), Q["ram"].format(t["ram"])),
            ("ssd", t["ssd"], not t.get("ssd_optional"), page("spec"), Q["ssd"].format(t["ssd"]) + (SSD_NOTE if t.get("ssd_optional") else "")), ("warranty", t["warranty"], True, page("warranty"), Q["warranty"].format(t["warranty"]))]
    rows += [("iso_27001", None, True, page("iso27"), Q["iso27"])] if "iso27" in has else []
    rows += [("manufacturer_authorization", None, True, page("uq"), Q["uq"])] if "uq" in has else []
    rows += [("energy_label", None, False, page("spec2"), Q["energy"])] if t.get("energy") else []
    return rows


def check_tender(key: str, t: dict, pdf: bytes):
    pages = read_pages(BytesIO(pdf))
    assert patterns.is_tender_document(pages), key
    want = set(expected_quotes(t))
    key_of = lambda r: (r["attribute"], r["value"], r["mandatory"], r["page"], r["quote"])
    got = {key_of(r) for r in patterns.requirements(pages)}
    if want != got:
        raise SystemExit(f"{t['file']}: bộ đọc theo mẫu câu ra khác.\n  thiếu: {sorted(want - got, key=str)}\n  thừa: {sorted(got - want, key=str)}")
    prepared = [r for r in json.loads((DATA / "requirements.json").read_text(encoding="utf-8")) if r["tender_id"] == key]
    if prepared and {key_of(r) for r in prepared} != {(*w[:4], w[4].removesuffix(SSD_NOTE)) for w in want}:
        raise SystemExit(f"{t['file']}: không khớp requirements.json")


# ---------- Tài liệu của công ty ----------

def company_docs() -> dict[str, list[list]]:
    who = [["Tên đơn vị", COMPANY], ["Mã số thuế", "0000000000 (giả lập)"], ["Địa chỉ", "Số 1 đường Ví Dụ, phường Minh Họa"]]
    info = lambda rows: table(["Thông tin", "Nội dung"], rows, [.35, .65])
    sign = Paragraph("Đại diện đơn vị phát hành<br/><i>(Bản giả lập, không ký tên, không đóng dấu)</i>", MID)
    iso = lambda std, number, scope, start, end: [[Spacer(1, 40), Paragraph("Giấy chứng nhận", BIG), Paragraph(f"Hệ thống quản lý phù hợp tiêu chuẩn {std}", H1),
        info([["Số chứng nhận", number], *who, ["Phạm vi", scope], ["Ngày cấp", start]]), p(f"Chứng nhận có hiệu lực đến ngày {end}."),
        p("Đơn vị được chứng nhận chịu đánh giá giám sát định kỳ hằng năm. Chứng nhận mất hiệu lực khi bị đình chỉ hoặc thu hồi."), Spacer(1, 30),
        Paragraph("Tổ chức Chứng nhận Minh Họa (giả lập)", MID), sign]]
    return {
        "cong-ty/dkkd.pdf": [[Spacer(1, 30), Paragraph("Giấy chứng nhận đăng ký doanh nghiệp", BIG), Paragraph("Công ty trách nhiệm hữu hạn hai thành viên trở lên", MID),
            info([*who, ["Đăng ký lần đầu", "12/03/2016"], ["Đăng ký thay đổi", "Lần thứ 4, ngày 18/06/2025"], ["Vốn điều lệ", "20.000.000.000 VND"], ["Người đại diện", "Nguyễn Văn Ví Dụ (nhân vật giả lập), Giám đốc"]]),
            h2("Ngành nghề kinh doanh"), table(["STT", "Tên ngành"], [["1", "Bán buôn máy vi tính, thiết bị ngoại vi và phần mềm"], ["2", "Sửa chữa máy vi tính và thiết bị ngoại vi"], ["3", "Tư vấn máy vi tính và quản trị hệ thống máy vi tính"], ["4", "Lắp đặt hệ thống mạng nội bộ"]], [.1, .9]), sign]],
        "cong-ty/bctc-2023-2025.pdf": [
            [Paragraph("Báo cáo tài chính tổng hợp", BIG), Paragraph("Các năm 2023, 2024, 2025. Đơn vị tính: tỷ đồng", MID), info(who), h2("Kết quả hoạt động kinh doanh"),
             table(["Chỉ tiêu", "2023", "2024", "2025"], [["Doanh thu thuần", "38,0", "44,0", "53,0"], ["Giá vốn hàng bán", "32,1", "37,0", "44,3"], ["Lợi nhuận gộp", "5,9", "7,0", "8,7"], ["Chi phí bán hàng và quản lý", "3,8", "4,4", "5,3"], ["Lợi nhuận trước thuế", "2,1", "2,6", "3,4"], ["Lợi nhuận sau thuế", "1,7", "2,1", "2,7"]], [.46, .18, .18, .18]),
             p("Doanh thu bình quân ba năm: 45 tỷ VND.")],
            [h2("Bảng cân đối kế toán, tại ngày 31 tháng 12"), table(["Chỉ tiêu", "2023", "2024", "2025"], [["Tài sản ngắn hạn", "19,4", "22,8", "27,5"], ["Tài sản dài hạn", "6,2", "6,9", "7,6"], ["Tổng tài sản", "25,6", "29,7", "35,1"], ["Nợ ngắn hạn", "11,3", "13,1", "15,8"], ["Nợ dài hạn", "1,5", "1,7", "1,7"], ["Vốn chủ sở hữu", "12,8", "14,9", "17,6"]], [.46, .18, .18, .18]),
             h2("Thuyết minh"), p("Số liệu do bản demo tự đặt ra để minh họa, chưa qua kiểm toán và không phản ánh doanh nghiệp nào."), p("Vốn chủ sở hữu tăng tương ứng với lợi nhuận sau thuế giữ lại của từng năm."), sign]],
        "cong-ty/cau-hinh-laptop.pdf": [[Paragraph("Bảng cấu hình máy tính xách tay dự kiến chào", BIG), Paragraph(COMPANY, MID),
            table(["Hạng mục", "Thông số"], [["Model", "Demo Book 14 (sản phẩm giả lập)"], ["Bộ nhớ RAM", "32 GB DDR5"], ["Ổ cứng SSD", "512 GB NVMe"], ["Bộ xử lý", "10 nhân, xung nhịp cơ bản 2,1 GHz"], ["Màn hình", "14 inch, Full HD, chống chói"], ["Kết nối", "Wi-Fi 6E, Bluetooth 5.3, 02 USB-C, 02 USB-A, HDMI"], ["Bảo mật", "TPM 2.0, cảm biến vân tay"], ["Trọng lượng", "1,38 kg"]], [.35, .65]),
            p("Tài liệu này dùng để đối chiếu cả hai điều kiện về bộ nhớ và ổ lưu trữ."), sign]],
        "cong-ty/cau-hinh-laptop-plus.pdf": [[Paragraph("Bảng cấu hình máy tính xách tay phương án 2", BIG), Paragraph(COMPANY, MID),
            table(["Hạng mục", "Thông số"], [["Model", "Demo Book 14 Plus (sản phẩm giả lập)"], ["Bộ nhớ RAM", "32 GB DDR5"], ["Ổ cứng SSD", "1024 GB NVMe"], ["Bảo hành", "24 tháng"], ["Bộ xử lý", "12 nhân, xung nhịp cơ bản 2,2 GHz"], ["Màn hình", "14 inch, Full HD, chống chói"], ["Trọng lượng", "1,42 kg"]], [.35, .65]),
            p("Khả năng cung ứng, số lượng và giá chưa được xác nhận trong tài liệu này."), sign]],
        "cong-ty/cam-ket-bao-hanh.pdf": [[Paragraph("Cam kết bảo hành", BIG), p(f"{COMPANY} cam kết bảo hành 36 tháng cho máy tính xách tay, tính từ ngày ký biên bản nghiệm thu."),
            table(["Nội dung", "Cam kết"], [["Tiếp nhận sự cố", "Từ 08 giờ đến 17 giờ các ngày làm việc"], ["Phản hồi", "Trong 04 giờ làm việc"], ["Khắc phục tại chỗ", "Trong 02 ngày làm việc"], ["Máy dự phòng", "Cho mượn khi thời gian sửa quá 02 ngày"], ["Linh kiện", "Hàng mới, chính hãng"]], [.35, .65]), sign]],
        "cong-ty/iso9001.pdf": iso("ISO 9001:2015", "DEMO-QMS-0091", "Cung cấp, lắp đặt và bảo trì thiết bị công nghệ thông tin", "01/04/2025", "31/03/2028"),
        "cong-ty/iso27001.pdf": iso("ISO/IEC 27001:2022", "DEMO-ISMS-0270", "Cung cấp và bảo trì thiết bị công nghệ thông tin", "01/12/2023", "30/11/2026"),
        "cong-ty/hop-dong-2024.pdf": [[Paragraph("Hợp đồng mua bán máy tính xách tay", BIG), Paragraph("Số 24/2024/HĐMB (giả lập). Dùng kê khai hợp đồng tương tự, giá trị 12 tỷ VND", MID),
            info([["Bên mua", "Công ty Khách Hàng Minh Họa (giả lập)"], ["Bên bán", COMPANY], ["Ngày ký", "10/05/2024"], ["Nghiệm thu", "28/06/2024"], ["Tình trạng", "Đã thanh lý, hoàn thành 100%"]]),
            table(["STT", "Hàng hóa", "Số lượng", "Thành tiền (VND)"], [["1", "Máy tính xách tay", "600 chiếc", "11.400.000.000"], ["2", "Phụ kiện và dịch vụ cài đặt", "600 bộ", "600.000.000"], ["", "Tổng cộng", "", "12.000.000.000"]], [.1, .42, .2, .28]), sign]],
        "giay-uy-quyen_gia-lap.pdf": [[Spacer(1, 20), Paragraph("Giấy ủy quyền bán hàng", BIG), Paragraph("Số 2026/UQ-DEMO", MID), p("Hãng sản xuất: Hãng giả lập Demo Computer."),
            p(f"Hãng ủy quyền cho {COMPANY} chào bán máy tính xách tay và thiết bị CNTT của hãng, ký kết và thực hiện hợp đồng cung cấp tại Việt Nam."),
            info([["Bên nhận", COMPANY], ["Sản phẩm", "Dòng Demo Book và phụ kiện chính hãng"], ["Phạm vi", "Các gói thầu trong lãnh thổ Việt Nam"], ["Hỗ trợ của hãng", "Linh kiện thay thế và dịch vụ kỹ thuật"]]),
            p("Giấy ủy quyền có giá trị đến ngày 31/12/2027."), sign]],
        "iso27001-moi_gia-lap.pdf": iso("ISO/IEC 27001:2022", "DEMO-ISMS-0270, cấp lại lần 1", "Cung cấp và bảo trì thiết bị công nghệ thông tin", "01/12/2026", "30/11/2027"),
    }


def check_company(files: dict[str, bytes]):
    """Bộ đọc tài liệu phải ra đúng những gì company.json ghi."""
    evidence = [e for name in ("company", "catalog") for e in json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))["evidence"]]
    want = {f"cong-ty/{e['source']}": e for e in reversed(evidence)}
    want |= {"giay-uy-quyen_gia-lap.pdf": {"attribute": "manufacturer_authorization", "value": None, "valid_until": "2027-12-31"},
             "iso27001-moi_gia-lap.pdf": {"attribute": "iso_27001", "value": None, "valid_until": "2027-11-30"}}
    for name, e in want.items():
        got = patterns.company_document(read_pages(BytesIO(files[name])), name, COMPANY)
        if any(got[k] != e[k] for k in ("attribute", "value", "valid_until")):
            raise SystemExit(f"{name}: đọc ra {got}, cần {e}")


# ---------- Danh sách gói thầu CSV ----------

HEADER = discovery.CSV_TEMPLATE.strip().split(",")
NOTICES = [  # mã, tên, bên mời thầu, giá, ngày đăng, hạn nộp, mức gợi ý mong đợi
    *[(t["code"], t["name"], t["buyer"], t["budget"] + " VND", "21/12/2026", t["close"], "high") for t in TENDERS.values() if t["code"].startswith("GL-")],
    ("GL-2026-003", "Cung cấp laptop và máy tính bảng cho đội khảo sát", "Đơn vị Khảo sát Minh Họa (giả lập)", "5.900.000.000 VND", "22/12/2026", "02/02/2027", "high"),
    ("GL-2026-004", "Mua sắm máy tính để bàn cho phòng giao dịch", "Tổ chức Dịch vụ Minh Họa (giả lập)", "3.250.000.000 VND", "18/12/2026", "02/01/2027", "medium"),
    ("GL-2026-005", "Thuê máy in và dịch vụ in ấn năm 2027", "Văn phòng Minh Họa 2 (giả lập)", "1.150.000.000 VND", "20/12/2026", "25/01/2027", "medium"),
    ("GL-2026-006", "Nâng cấp phần mềm quản lý văn bản", "Trung tâm Hành chính Minh Họa (giả lập)", "4.700.000.000 VND", "23/12/2026", "27/01/2027", "medium"),
    ("GL-2026-007", "Cung cấp suất ăn ca cho công nhân", "Khu sản xuất Minh Họa (giả lập)", "6.400.000.000 VND", "19/12/2026", "20/01/2027", "low"),
    ("GL-2026-008", "Sửa chữa hệ thống chiếu sáng công cộng", "Ban Hạ tầng Minh Họa (giả lập)", "8.050.000.000 VND", "22/12/2026", "30/01/2027", "low"),
]


def csv_text(rows: list[list[str]]) -> bytes:
    import csv
    from io import StringIO
    out = StringIO()
    csv.writer(out, lineterminator="\n").writerows([HEADER, *rows])
    return out.getvalue().encode("utf-8-sig")  # có BOM để Excel mở đúng tiếng Việt


def csv_files() -> dict[str, bytes]:
    from datetime import date
    good = csv_text([[*n[:6], ""] for n in NOTICES])
    profile = json.loads((DATA / "discovery_profile.json").read_text(encoding="utf-8"))
    levels = [discovery.screen(n, profile, date(2026, 12, 26))["level"] for n in discovery.read_csv(good)]
    if levels != [n[6] for n in NOTICES]:
        raise SystemExit(f"CSV: mức gợi ý ra {levels}")
    bad = csv_text([["GL-LOI-1", "Gói sai ngày nộp", "Đơn vị Minh Họa (giả lập)", "1.000.000.000 VND", "20/12/2026", "31/02/2027", ""], ["", "Gói thiếu mã", "Đơn vị Minh Họa (giả lập)", "", "", "30/01/2027", ""]])
    try:
        discovery.read_csv(bad)
    except ValueError:
        return {"goi-thau_gia-lap.csv": good, "goi-thau-loi_gia-lap.csv": bad}
    raise SystemExit("CSV lỗi lại đọc được")


def main():
    fonts()
    files = {}
    for key, t in TENDERS.items():
        files[t["file"]] = build(t["file"], tender_pages(t))
        check_tender(key, t, files[t["file"]])
    company = {name: build(Path(name).name, pages) for name, pages in company_docs().items()}
    check_company(company)
    files |= company | csv_files()
    for name, data in files.items():
        (OUT / name).parent.mkdir(parents=True, exist_ok=True)
        (OUT / name).write_bytes(data)
        print(f"{name}: {len(data) // 1024 or 1} KB")


if __name__ == "__main__":
    main()
