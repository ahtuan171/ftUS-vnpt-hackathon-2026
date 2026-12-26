"""Câu trả lời AI soạn trước cho kịch bản quay demo: make ai-demo

Nội dung dưới đây viết sẵn, không phải app gọi AI: API trả `by: preset`, giao diện không ghi là "AI viết". Script chạy đúng các thao tác của kịch bản
để lấy đầu vào, rồi lưu mỗi câu trả lời theo mã băm của đầu vào đó. Dữ liệu khác kịch bản thì mã khác nên không bị trả lời nhầm.
Sửa câu lệnh cho AI, dữ liệu mẫu hoặc câu trả lời của luật thì phải chạy lại.
"""

import json
import re
import sys
import tempfile
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app.server import persist
from app.server.main import app
from app.server.state import State, state
from engine import llm

SUMMARY, CHECK, COMPARE, RISK, TODO, JOIN, WHO, UNMET, DOCS, WHY = (
    "Tóm tắt HSMT", "Yêu cầu nào nên soát kỹ?", "So sánh các cách bù", "Rủi ro lớn nhất là gì?", "Cần làm gì trước khi nộp?",
    "Gói này có nên tham gia không?", "Ai phù hợp để làm gói này?", "Yêu cầu nào chưa đạt?", "Tài liệu nào đang làm minh chứng?", "Vì sao R03 có kết quả này?")

STEPS = {  # gợi ý cách làm cho việc chưa có định mức, không có giờ công
    "N_iso_27001": {"steps": ["Kiểm tra ngày hết hạn của chứng chỉ ISO 27001 so với thời điểm đóng thầu", "Đối chiếu phạm vi chứng nhận và tên pháp nhân với công ty dự thầu",
                              "Nếu hết hạn, xin tổ chức chứng nhận cấp bản còn hiệu lực", "Người thứ hai đối chiếu bản sao với câu gốc trong HSMT"],
                    "output": "Bản sao chứng chỉ còn hiệu lực đến thời điểm đóng thầu, kèm số hiệu, phạm vi và ngày hết hạn."},
    "N_manufacturer_authorization": {"steps": ["Chốt sản phẩm chào cho gói này", "Gửi hãng tên gói thầu, bên mời thầu và tên sản phẩm để xin giấy ủy quyền", "Kiểm tra tên công ty, tên gói, sản phẩm và chữ ký trên giấy nhận được"],
                                     "output": "Giấy ủy quyền bán hàng ghi đúng gói thầu, đúng sản phẩm chào và còn hiệu lực."},
    "N_energy_label": {"steps": ["Hỏi hãng chứng nhận tiết kiệm năng lượng của đúng mẫu máy đang chào", "Đối chiếu mã sản phẩm trên chứng nhận với bảng cấu hình", "Ghi rõ đây là mục ưu tiên, không chặn hồ sơ nếu chưa có"],
                       "output": "Bản sao chứng nhận của đúng mẫu máy, hoặc ghi chú rằng hãng chưa cung cấp."},
}
REUSE = {"groups": [
    {"work_id": "S1", "name": "Hồ sơ pháp lý, ISO 9001", "requirement_ids": ["T1-R01", "T1-R02", "T2-R01", "T2-R02", "T3-R01", "T3-R02"],
     "reason": "Ba gói cùng đòi giấy đăng ký doanh nghiệp và ISO 9001 còn hiệu lực, nên một bộ bản sao dùng được cho cả ba.", "difference": None},
    {"work_id": "S2", "name": "Báo cáo tài chính 3 năm", "requirement_ids": ["T1-R03", "T1-R04", "T2-R04", "T2-R05", "T3-R03", "T3-R04"],
     "reason": "Cùng một bộ báo cáo tài chính 3 năm trả lời được cả hai yêu cầu của mỗi gói.", "difference": "Mức doanh thu khác nhau: T1 cần 20 tỷ, T2 cần 30 tỷ, T3 cần 15 tỷ VND."},
    {"work_id": "S3", "name": "Hợp đồng tương tự", "requirement_ids": ["T1-R05", "T2-R06", "T3-R05"],
     "reason": "Cả ba gói cần chứng minh một hợp đồng tương tự đã hoàn thành, chỉ phải tập hợp hồ sơ một lần.", "difference": "Giá trị tối thiểu khác nhau: T1 cần 6 tỷ, T2 cần 10 tỷ, T3 cần 5 tỷ VND."},
    {"work_id": "S4", "name": "Khảo sát cấu hình laptop", "requirement_ids": ["T1-R06", "T1-R07", "T2-R07", "T2-R08", "T3-R06", "T3-R07"],
     "reason": "Khảo sát một mẫu máy là có đủ thông số RAM và SSD để đối chiếu với cả ba gói.", "difference": "T2 cần RAM 32 GB, hai gói kia 16 GB. T3 cần SSD 1024 GB, hai gói kia 512 GB."},
    {"work_id": "S5", "name": "Cam kết bảo hành", "requirement_ids": ["T1-R08", "T2-R09", "T3-R08"],
     "reason": "Một cam kết bảo hành theo mức cao nhất đáp ứng được cả ba gói.", "difference": "T1 và T2 cần 36 tháng, T3 cần 24 tháng."},
]}

EMAILS = {
    "REQUEST_DOCUMENT": {"subject": "Đề nghị cấp giấy ủy quyền bán hàng Demo Book 14 (giả lập)", "body": """Kính gửi Hãng giả lập Demo Computer,

Công ty giả lập An Phát Demo đang chuẩn bị dự thầu gói “Mua sắm thiết bị CNTT cho cơ sở đào tạo” và dự kiến chào sản phẩm Demo Book 14 (giả lập) của Quý hãng.

HSMT yêu cầu nhà thầu có giấy ủy quyền bán hàng của nhà sản xuất. Kính đề nghị Quý hãng:
- Xem xét cấp giấy ủy quyền bán hàng cho sản phẩm trên, ghi rõ tên gói thầu.
- Cho biết hồ sơ chúng tôi cần gửi và thời gian xử lý dự kiến.

Hạn nộp thầu là 15/01/2027. Để kịp kiểm tra hồ sơ, chúng tôi mong nhận được giấy trước ngày 12/01/2027. Nếu không kịp thời hạn này, xin Quý hãng báo sớm để chúng tôi chủ động phương án khác.

Trân trọng cảm ơn,
[Người ký]
[Chức vụ]"""},
    "RENEW": {"subject": "Đề nghị gia hạn chứng chỉ ISO 27001", "body": """Kính gửi Đơn vị cấp chứng chỉ,

Chứng chỉ ISO 27001 của Công ty giả lập An Phát Demo đã hết hạn ngày 30/11/2026. Chúng tôi cần gia hạn để dự thầu gói “Trang bị máy trạm di động và phần mềm bảo mật”, trong đó HSMT yêu cầu chứng chỉ còn hiệu lực đến thời điểm đóng thầu là ngày 15/01/2027.

Kính đề nghị Quý đơn vị cho biết:
- Hồ sơ và các bước cần thực hiện.
- Lịch đánh giá sớm nhất có thể sắp xếp.
- Chi phí và thời gian cấp chứng chỉ mới.

Chúng tôi cần nhận chứng chỉ trước ngày 12/01/2027. Nếu chưa thể cấp kịp, xin Quý đơn vị thông báo sớm.

Trân trọng cảm ơn,
[Người ký]
[Chức vụ]"""},
}

_TEAM = "Rà soát cuối nên để NV1 giữ vì cần nhìn toàn bộ hồ sơ. Đây là đề xuất của bộ tối ưu, bạn quyết định cuối cùng."
_ORIGIN = "Các con số trên lấy theo câu gốc trong HSMT."
START = {
    "T1": {
        SUMMARY: "Gói T1 mua laptop cho khối văn phòng, hạn nộp 15/01/2027. HSMT có 8 yêu cầu và cả 8 đều bắt buộc.\n- Pháp lý: đăng ký doanh nghiệp (trang 8), ISO 9001 (trang 12).\n- Tài chính và kinh nghiệm: báo cáo tài chính 3 năm, doanh thu từ 20 tỷ VND (trang 15), hợp đồng tương tự từ 6 tỷ VND (trang 17).\n- Kỹ thuật: RAM từ 16 GB, SSD từ 512 GB (trang 23), bảo hành từ 36 tháng (trang 27).\nVì mọi mục đều bắt buộc, thiếu một mục là không đủ điều kiện.",
        CHECK: "Mọi yêu cầu đã được xác nhận. Nếu có thời gian soát lại, nên ưu tiên ba mục có con số, vì đọc sai số là kết luận sai:\n- Doanh thu tối thiểu 20 tỷ VND, trang 15.\n- Hợp đồng tương tự tối thiểu 6 tỷ VND, trang 17.\n- RAM tối thiểu 16 GB, trang 23.",
        COMPARE: "Gói T1 không còn điều kiện nào cần bù. Bạn có thể sang bước xếp nguồn lực.",
        RISK: "Đối chiếu yêu cầu không còn rủi ro nào ở gói T1. Việc còn lại là giữ minh chứng đúng phiên bản và kiểm tra kỹ báo giá trước khi nộp.",
        TODO: "Gói T1 không còn vấn đề nào về điều kiện. Bạn có thể duyệt tham gia và chuẩn bị hồ sơ, hạn nộp là 15/01/2027.",
        JOIN: "Nên tham gia. Công ty đạt 8/8 yêu cầu, tất cả đều bắt buộc, và đội đủ giờ làm cùng các gói khác.\nĐây là gợi ý dựa trên điều kiện và nguồn lực, không phải xác suất trúng thầu.",
        WHO: "Việc của gói T1 nên chia theo chuyên môn:\n- NV3 soạn, ghép hồ sơ và lo hợp đồng tương tự.\n- NV1 cùng NV3 làm hồ sơ pháp lý và ISO 9001, rồi rà soát cuối.\n- NV4 làm phương án kỹ thuật, khảo sát cấu hình và cam kết bảo hành.\n- NV5 làm báo cáo tài chính 3 năm và bảng giá.\n" + _TEAM,
        UNMET: "Không có yêu cầu nào chưa đạt. Gói T1 đã sẵn sàng về điều kiện.",
        DOCS: "Gói T1 đang dùng các tài liệu sau:\n- Pháp lý: Giấy đăng ký doanh nghiệp, ISO 9001.\n- Tài chính: Báo cáo tài chính 2023–2025, dùng cho cả yêu cầu về doanh thu.\n- Kinh nghiệm: Hợp đồng cung cấp laptop 2024.\n- Kỹ thuật: Cấu hình laptop dự kiến chào và Cam kết bảo hành.",
        WHY: "R03 đạt vì công ty có Báo cáo tài chính 2023–2025, đúng 3 năm gần nhất mà HSMT yêu cầu. Đây là điều kiện bắt buộc.",
    },
    "T2": {
        SUMMARY: "Gói T2 mua máy trạm di động và phần mềm bảo mật, hạn nộp 15/01/2027. HSMT có 10 yêu cầu, 9 bắt buộc.\n- Pháp lý: đăng ký doanh nghiệp (trang 9), ISO 9001 (trang 13), ISO 27001 (trang 14).\n- Tài chính và kinh nghiệm: báo cáo tài chính 3 năm, doanh thu từ 30 tỷ VND (trang 16), hợp đồng tương tự từ 10 tỷ VND (trang 18).\n- Kỹ thuật: RAM từ 32 GB, SSD từ 512 GB (trang 24), bảo hành từ 36 tháng (trang 29).\nĐiểm cần để ý là ISO 27001 phải còn hiệu lực đến lúc đóng thầu.",
        CHECK: "Mọi yêu cầu đã được xác nhận. Nếu có thời gian soát lại, nên ưu tiên ba mục có con số:\n- Doanh thu tối thiểu 30 tỷ VND, trang 16.\n- Hợp đồng tương tự tối thiểu 10 tỷ VND, trang 18.\n- RAM tối thiểu 32 GB, trang 24.\n" + _ORIGIN,
        COMPARE: "Nên xử lý theo thứ tự này:\n- Bắt buộc: gia hạn ISO 27001, ước tính 14 ngày và vẫn kịp hạn. Đây là cách duy nhất đang có, nên bắt đầu ngay.\n- Không bắt buộc: chứng nhận tiết kiệm năng lượng. Kho chưa có cách xử lý, cần người kiểm tra với hãng.\nSố ngày là ước tính. Hãy gửi email hỏi đơn vị cấp chứng chỉ để chốt lịch.",
        RISK: "Rủi ro lớn nhất là chứng chỉ ISO 27001 đã hết hạn ngày 30/11/2026. Đây là điều kiện bắt buộc, nên chưa có bản mới thì gói T2 chưa đủ điều kiện, dù các mục khác đã đạt.",
        TODO: "Trước 15/01/2027 cần xong hai việc:\n1. Có chứng chỉ ISO 27001 còn hiệu lực. Việc này bắt buộc, nên làm trước.\n2. Bổ sung chứng nhận tiết kiệm năng lượng của thiết bị nếu có. Việc này nên làm nhưng không chặn hồ sơ.",
        JOIN: "Cần cân nhắc. Công ty đạt 8/10 yêu cầu, trong đó 8/9 điều kiện bắt buộc.\nChỉ còn một điểm chặn: ISO 27001 hết hạn ngày 30/11/2026. Đội vẫn đủ giờ làm gói này cùng các gói khác, nên có thể theo tiếp nếu gia hạn kịp.\nĐây là gợi ý, không phải xác suất trúng thầu.",
        WHO: "Việc của gói T2 nên chia theo chuyên môn:\n- NV2 soạn, ghép hồ sơ; NV1 rà soát cuối.\n- NV2 cùng NV3 làm hồ sơ pháp lý, ISO 9001 và hợp đồng tương tự.\n- NV4 làm phương án kỹ thuật, khảo sát cấu hình và cam kết bảo hành.\n- NV5 làm báo cáo tài chính 3 năm và bảng giá.\n" + _TEAM,
        UNMET: "Còn 2 yêu cầu chưa đạt:\n- ISO 27001 hết hạn ngày 30/11/2026. Mục này bắt buộc nên phải xử lý trước.\n- Chứng nhận tiết kiệm năng lượng chưa có minh chứng. Đây chỉ là điểm ưu tiên.",
        DOCS: "Gói T2 đang dùng các tài liệu sau:\n- Pháp lý: Giấy đăng ký doanh nghiệp, ISO 9001, ISO 27001.\n- Tài chính: Báo cáo tài chính 2023–2025, dùng cho cả yêu cầu về doanh thu.\n- Kinh nghiệm: Hợp đồng cung cấp laptop 2024.\n- Kỹ thuật: Cấu hình laptop dự kiến chào và Cam kết bảo hành.",
        WHY: "R03 chưa đạt vì ISO 27001 chỉ có hiệu lực đến 30/11/2026, trong khi HSMT đòi còn hiệu lực đến lúc đóng thầu là 15/01/2027. Đây là điều kiện bắt buộc, cần có bản gia hạn.",
    },
    "T3": {
        SUMMARY: "Gói T3 mua thiết bị CNTT cho cơ sở đào tạo, hạn nộp 15/01/2027. HSMT có 9 yêu cầu, 8 bắt buộc.\n- Pháp lý: đăng ký doanh nghiệp (trang 7), giấy ủy quyền của nhà sản xuất (trang 9), ISO 9001 (trang 11).\n- Tài chính và kinh nghiệm: báo cáo tài chính 3 năm, doanh thu từ 15 tỷ VND (trang 13), hợp đồng tương tự từ 5 tỷ VND (trang 15).\n- Kỹ thuật: RAM từ 16 GB (trang 20), bảo hành từ 24 tháng (trang 25).\nĐiểm cần để ý là giấy ủy quyền, vì phải xin từ hãng.",
        CHECK: "Mọi yêu cầu đã được xác nhận. Nếu có thời gian soát lại, nên ưu tiên ba mục có con số:\n- Doanh thu tối thiểu 15 tỷ VND, trang 13.\n- Hợp đồng tương tự tối thiểu 5 tỷ VND, trang 15.\n- RAM tối thiểu 16 GB, trang 20.\n" + _ORIGIN,
        COMPARE: "Nên xử lý theo thứ tự này:\n- Bắt buộc: xin giấy ủy quyền từ Hãng giả lập Demo Computer, ước tính 7 ngày và kịp hạn. Nên gửi email ngay.\n- Không bắt buộc: SSD 1024 GB. Có thể đổi sang chào Demo Book 14 Plus (giả lập), nhưng chưa biết số ngày nên chưa rõ có kịp không.\nNếu cần ưu tiên, hãy lo giấy ủy quyền trước. Số ngày chỉ là ước tính.",
        RISK: "Rủi ro lớn nhất là chưa có giấy ủy quyền bán hàng của nhà sản xuất. Đây là điều kiện bắt buộc và phụ thuộc vào hãng, nên cần liên hệ sớm.",
        TODO: "Trước 15/01/2027 cần xong hai việc:\n1. Có giấy ủy quyền bán hàng của nhà sản xuất. Việc này bắt buộc, nên làm trước.\n2. Cân nhắc đổi cấu hình để đạt SSD 1024 GB. Việc này nên làm nhưng không chặn hồ sơ.",
        JOIN: "Cần cân nhắc. Công ty đạt 7/9 yêu cầu, trong đó 7/8 điều kiện bắt buộc.\nChỉ còn một điểm chặn: chưa có giấy ủy quyền của nhà sản xuất. Đội đủ giờ làm cùng các gói khác, nên có thể theo tiếp nếu hãng cấp giấy kịp.\nĐây là gợi ý, không phải xác suất trúng thầu.",
        WHO: "Việc của gói T3 nên chia theo chuyên môn:\n- NV1 soạn, ghép và rà soát cuối hồ sơ.\n- NV3 làm hồ sơ pháp lý và ISO 9001, cùng NV2 làm hợp đồng tương tự.\n- NV4 làm phương án kỹ thuật, khảo sát cấu hình và cam kết bảo hành.\n- NV5 làm báo cáo tài chính 3 năm và bảng giá.\n" + _TEAM,
        UNMET: "Còn 2 yêu cầu chưa đạt:\n- Chưa có giấy ủy quyền bán hàng của nhà sản xuất. Mục này bắt buộc nên phải xử lý trước.\n- SSD của máy đang chào là 512 GB, HSMT ưu tiên 1024 GB. Mục này không bắt buộc.",
        DOCS: "Gói T3 đang dùng các tài liệu sau:\n- Pháp lý: Giấy đăng ký doanh nghiệp, ISO 9001.\n- Tài chính: Báo cáo tài chính 2023–2025, dùng cho cả yêu cầu về doanh thu.\n- Kinh nghiệm: Hợp đồng cung cấp laptop 2024.\n- Kỹ thuật: Cấu hình laptop dự kiến chào và Cam kết bảo hành. Riêng SSD đã có tài liệu nhưng thông số chưa đạt mức HSMT nêu.",
        WHY: "R03 đạt vì công ty có Báo cáo tài chính 2023–2025, đúng 3 năm gần nhất mà HSMT yêu cầu. Đây là điều kiện bắt buộc.",
    },
}
AFTER = {  # sau khi T2, T3 đã bổ sung điều kiện bắt buộc
    "T2": {
        COMPARE: "Điều kiện bắt buộc đã đủ. Chỉ còn chứng nhận tiết kiệm năng lượng, không bắt buộc và chưa có cách xử lý trong kho. Bạn có thể hỏi hãng, nhưng không cần chờ mới nộp.",
        RISK: "Không còn rủi ro nào chặn hồ sơ. Điểm yếu còn lại là chưa có chứng nhận tiết kiệm năng lượng, một mục HSMT ưu tiên nhưng không bắt buộc.",
        TODO: "Trước 15/01/2027 chỉ còn một việc nên làm: bổ sung chứng nhận tiết kiệm năng lượng của thiết bị nếu có. Việc này không chặn hồ sơ.",
        JOIN: "Nên tham gia. Công ty đạt 9/10 yêu cầu và đủ 9/9 điều kiện bắt buộc. Đội cũng đủ giờ làm cùng các gói khác.\nĐây là gợi ý, không phải xác suất trúng thầu.",
        UNMET: "Còn 1 yêu cầu chưa đạt: chứng nhận tiết kiệm năng lượng chưa có minh chứng. Đây là điểm ưu tiên, không chặn hồ sơ.",
    },
    "T3": {
        COMPARE: "Điều kiện bắt buộc đã đủ. Muốn đạt thêm SSD 1024 GB thì có thể đổi sang chào Demo Book 14 Plus (giả lập), nhưng chưa biết số ngày nên chưa rõ có kịp không. Nếu gấp, nên giữ cấu hình hiện tại.",
        RISK: "Không còn rủi ro nào chặn hồ sơ. Điểm yếu còn lại là SSD 512 GB, thấp hơn mức 1024 GB mà HSMT ưu tiên.",
        TODO: "Trước 15/01/2027 chỉ còn một việc nên làm: cân nhắc đổi cấu hình để đạt SSD 1024 GB. Việc này không chặn hồ sơ.",
        JOIN: "Nên tham gia. Công ty đạt 8/9 yêu cầu và đủ 8/8 điều kiện bắt buộc. Đội cũng đủ giờ làm cùng các gói khác.\nĐây là gợi ý, không phải xác suất trúng thầu.",
        UNMET: "Còn 1 yêu cầu chưa đạt: SSD 512 GB, thấp hơn mức 1024 GB. Đây là mục không bắt buộc nên không chặn hồ sơ.",
        DOCS: START["T3"][DOCS].replace("doanh nghiệp, ISO 9001.", "doanh nghiệp, ISO 9001, giấy ủy quyền của nhà sản xuất."),
    },
}

# (câu trang trọng, câu rút gọn) cho từng dòng của bản nháp. {n}: mức HSMT cần, {v}: thông số của công ty, {c}: nguồn.
LINES = [
    ("đăng ký doanh nghiệp", "Nhà thầu có giấy chứng nhận đăng ký doanh nghiệp còn hiệu lực {c}.", "Đăng ký doanh nghiệp còn hiệu lực {c}"),
    ("ISO 9001", "Hệ thống quản lý chất lượng của nhà thầu được chứng nhận theo ISO 9001, còn hiệu lực đến thời điểm đóng thầu {c}.", "ISO 9001 còn hiệu lực {c}"),
    ("ISO 27001", "Nhà thầu duy trì chứng chỉ an toàn thông tin ISO 27001, còn hiệu lực đến thời điểm đóng thầu {c}.", "ISO 27001 còn hiệu lực {c}"),
    ("báo cáo tài chính", "Về năng lực tài chính, nhà thầu nộp kèm báo cáo tài chính giai đoạn 2023–2025 {c}.", "Báo cáo tài chính 2023–2025 {c}"),
    ("Doanh thu", "Doanh thu bình quân trong giai đoạn này đạt {v} tỷ VND mỗi năm, cao hơn mức tối thiểu {n} tỷ VND mà HSMT yêu cầu {c}.", "Doanh thu bình quân {v} tỷ VND, cần {n} tỷ {c}"),
    ("hợp đồng tương tự", "Về kinh nghiệm, nhà thầu đã hoàn thành hợp đồng cung cấp laptop năm 2024 trị giá {v} tỷ VND, cao hơn mức tối thiểu {n} tỷ VND {c}.", "Hợp đồng laptop 2024 trị giá {v} tỷ VND, cần {n} tỷ {c}"),
    ("ủy quyền", "Nhà thầu có giấy ủy quyền bán hàng của nhà sản xuất cho sản phẩm dự kiến chào {c}.", "Có giấy ủy quyền của nhà sản xuất {c}"),
    ("RAM", "Sản phẩm dự kiến chào có RAM {v} GB, đáp ứng mức tối thiểu {n} GB của HSMT {c}.", "RAM {v} GB, cần {n} GB {c}"),
    ("SSD", "Ổ cứng SSD có dung lượng {v} GB, đáp ứng mức tối thiểu {n} GB {c}.", "SSD {v} GB, cần {n} GB {c}"),
    ("bảo hành", "Nhà thầu cam kết bảo hành {v} tháng, đáp ứng thời gian tối thiểu {n} tháng mà HSMT yêu cầu {c}.", "Bảo hành {v} tháng, cần {n} tháng {c}"),
]
SOLUTION = {"formal": "Nội dung giả lập: Nhà thầu đề xuất triển khai theo ba giai đoạn. Trước hết, nhà thầu giao thử 10 máy để hai bên thống nhất cấu hình. Sau khi cấu hình được chốt, số máy còn lại được giao theo hai đợt. Tại nơi sử dụng, nhà thầu cài đặt máy và hướng dẫn người dùng.",
            "short": "Nội dung giả lập:\n- Giao thử 10 máy, chốt cấu hình.\n- Giao phần còn lại theo hai đợt.\n- Cài đặt và hướng dẫn tại chỗ."}


def _section(key: str, text: str) -> dict[str, str] | None:
    """Bản trang trọng và rút gọn của một mục. None khi mục còn chỗ trống hoặc không có trong kịch bản."""
    if key == "general":
        name, company, product = (line.split(": ", 1)[1] for line in text.splitlines())
        return {"formal": f"{company} trân trọng gửi hồ sơ tham dự gói thầu “{name}”. Sản phẩm dự kiến chào là {product}.", "short": f"{name}\n{company}\nChào: {product}"}
    if key == "solution":
        return SOLUTION if text.startswith("Nội dung giả lập: giao thử 10 máy") else None
    formal, short = [], []
    for line in text.splitlines():
        need, rest = re.fullmatch(r"- (.+?): (.+)", line).groups()
        cite = re.search(r"\[[^\[\]]+\]$", rest)[0]
        number = lambda s: (re.findall(r"(\d+) (?:tỷ|GB|tháng)", s) or [""])[-1]
        _, long, brief = next(x for x in LINES if x[0].lower() in need.lower())
        values = {"n": number(need), "v": number(rest), "c": cite}
        formal.append(long.format(**values))
        short.append("- " + brief.format(**values))
    return {"formal": "\n".join(formal), "short": "\n".join(short)}


def build() -> dict[str, dict]:
    saved, answer = {}, {}

    def record(system: str, user: str) -> llm.Reply:
        if not answer:  # lời gọi phụ của app, không phải câu đang soạn
            raise llm.AIUnavailable("chưa soạn câu này")
        saved[llm.key_of(system, user)] = dict(answer)
        return llm.Reply(dict(answer), "", None, preset=True)

    client = TestClient(app)

    def call(method: str, path: str, **body) -> dict:
        response = client.request(method, "/api" + path, json=body or None)
        response.raise_for_status()
        return response.json()

    def expect(data: dict, path: str, **body):
        """Đi qua đúng phần kiểm tra của app: câu soạn sẵn thêm số liệu hoặc mất nguồn thì dừng ngay."""
        answer.clear()
        answer.update(data)
        result = call("POST", path, **body)
        assert result["by"] == "preset", (path, body, result)
        answer.clear()

    def chats(answers: dict):
        for tender_id, by_question in answers.items():
            for question, text in by_question.items():
                expect({"text": text}, "/copilot", tender_id=tender_id, question=question)

    def bids():
        for tender_id in ("T1", "T2", "T3"):
            state.bids.pop(tender_id, None)  # bỏ mục đã sửa ở lượt trước để lấy lại bản gốc
            call("POST", f"/bids/{tender_id}/generate")
            for s in call("GET", f"/bids/{tender_id}")["sections"]:
                if "[CẦN BỔ SUNG" in s["text"] or not (new := _section(s["key"], s["text"])):
                    continue
                for current in (s["text"], new["formal"], new["short"]):  # viết lại tiếp từ bản vừa dùng cũng phải có câu trả lời
                    call("PATCH", f"/bids/{tender_id}/sections/{s['key']}", text=current)
                    for style, text in new.items():
                        expect({"text": text}, "/assist/section", tender_id=tender_id, key=s["key"], style=style)

    original = llm.ask_json, State.today
    llm.ask_json, State.today = record, lambda self: date(2026, 12, 26)
    try:
        call("POST", "/reset")
        expect(REUSE, "/reuse/find")
        call("POST", "/task-analysis", tender_ids=["T1", "T2", "T3"])
        for work_id, hint in STEPS.items():
            expect(hint, f"/task-analysis/works/{work_id}/steps")
        for tender_id, kind in (("T3", "REQUEST_DOCUMENT"), ("T2", "RENEW")):
            items = call("GET", f"/tenders/{tender_id}/remedies")["items"]
            expect(EMAILS[kind], "/assist/email", remedy_id=next(o["id"] for i in items for o in i["options"] if o["kind"] == kind))
        chats(START)
        bids()
        call("POST", "/evidence/E06/renew", valid_until="2027-11-30")  # nút gia hạn mô phỏng ở bước 4
        bids()
        call("POST", "/demo/prepare", stage="drafted")
        chats(AFTER)
        bids()
        call("POST", "/reset")
    finally:
        llm.ask_json, State.today = original
    return saved


if __name__ == "__main__":
    persist.DB_FILE = Path(tempfile.mkdtemp()) / "workspace.db"  # không đụng dữ liệu đang làm
    data = build()
    llm.DEMO_FILE.write_text(json.dumps(dict(sorted(data.items())), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    sys.stdout.write(f"Đã lưu {len(data)} câu trả lời vào {llm.DEMO_FILE.name}\n")
