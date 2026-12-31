"""M1 冻结题集。source 指定提问所在的资料库及正例出处，expected 为空时要求整个结果为空。"""

from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HANDBOOK = "员工手册"
BONUS = "人事奖金说明"
GUIDE = "工坊指南"
FILES = {
    HANDBOOK: ROOT / "doc/examples/员工手册.md",
    BONUS: ROOT / "doc/examples/人事奖金说明.md",
    GUIDE: ROOT / "test/fixtures/工坊指南.md",
}
LIBRARIES = {"云杉制度": (HANDBOOK, BONUS), "松岚工坊": (GUIDE,)}
LIBRARY_OF = {name: kb for kb, names in LIBRARIES.items() for name in names}
CHUNK_SIZE = 500
OVERLAP = 50
THRESHOLD = 0.55
TOP_K = (1, 3)


@dataclass(frozen=True)
class Case:
    group: str
    question: str
    expected: str | None
    source: str
    role: str = "hr_admin"


# 保留 V1 的原题和断言。HR 可以同时读取手册和奖金说明。
FIXED = (
    Case("固定回归", "年假有多少天？", "带薪年假 8 天", HANDBOOK),
    Case("固定回归", "带薪年休假有几天", "带薪年假 8 天", HANDBOOK),
    Case("固定回归", "年假如何申请", "请假申请", HANDBOOK),
    Case("固定回归", "年假要提前几天申请", "提前两个工作日", HANDBOOK),
    Case("固定回归", "年假如何撤销", "撤销申请", HANDBOOK),
    Case("固定回归", "每月最多补卡几次", "3 次", HANDBOOK),
    Case("固定回归", "出差报销期限是多少个工作日", "10 个工作日", HANDBOOK),
    Case("固定回归", "市内交通报销要在几天内提交", "5 个工作日", HANDBOOK),
    Case("固定回归", "出差报销需要哪些材料", "交通票据", HANDBOOK),
    Case("固定回归", "设备编号在哪里", "机身底部", HANDBOOK),
    Case("固定回归", "门禁卡遗失怎么办", "挂失", HANDBOOK),
    Case("固定回归", "会议室可以提前几天预约", "7 天", HANDBOOK),
    Case("固定回归", "培训预算是多少", "2000 元", HANDBOOK),
    Case("固定回归", "P5 的年终奖系数是多少", "1.00", BONUS),
    Case("固定回归", "P6 的年终奖系数是多少", "1.15", BONUS),
    Case("固定回归", "Ｐ７ 的年终奖金系数是多少", "1.35", BONUS),
    Case("固定回归", "P7 的内部核对编号", "HR-735", BONUS),
    Case("固定回归", "P8 的复核地点在哪里", "上海办公室", BONUS),
    Case("固定回归", "奖金发放日期", "2 月 6 日", BONUS),
    Case("固定回归", "奖金核算表保存期限", "3 年", BONUS),
    Case("固定回归", "P8 的年终奖系数是多少", None, BONUS),
    Case("固定回归", "P9 的年终奖系数是多少", None, BONUS),
    Case("固定回归", "P7 的复核地点是哪里", None, BONUS),
    Case("固定回归", "年假可以折现吗", None, HANDBOOK),
    Case("固定回归", "年假能否结转到下一年", None, HANDBOOK),
    Case("固定回归", "停车券在哪里领取", None, HANDBOOK),
    Case("固定回归", "产假有多少天", None, HANDBOOK),
)

# 以下三种说法在 V1 阶段已经试过，单列，避免把它们当成未见过的问题。
EXAMPLES = (
    Case("改写示例", "休息几天还能领工资？", "带薪年假 8 天", HANDBOOK),
    Case("改写示例", "每年能休几天还照发工资？", "带薪年假 8 天", HANDBOOK),
    Case("改写示例", "进公司的卡找不到了，先联系谁？", "联系前台挂失", HANDBOOK),
)

# 单独建库，独立题只用于测量，不据此调整本轮规则或阈值。
HELD_OUT = (
    Case("独立改写", "头一回来，用什么换入场证？", "出示预约码", GUIDE),
    Case("独立改写", "访客证弄丢了，打哪个电话？", "分机 621", GUIDE),
    Case("独立改写", "大箱子可以放在哪儿？", "北楼一层", GUIDE),
    Case("独立改写", "下雨借的伞还到哪儿？", "归还至南门", GUIDE),
    Case("独立改写", "小朋友几岁以下来捏陶得有家长跟着？", "未满 12 岁", GUIDE),
    Case("独立改写", "陶艺课不想上了，最少提前几天退课？", "开课前 3 天", GUIDE),
    Case("独立改写", "烧好的陶器收到通知后去哪儿取？", "西侧仓库", GUIDE),
    Case("独立改写", "木工课一个班能收多少人？", "最多招收 8 人", GUIDE),
    Case("独立改写", "绘画课要自己带什么？", "自备画布", GUIDE),
    Case("独立改写", "借工具交的保证金怎么退给我？", "原支付渠道", GUIDE),
    Case("独立改写", "器材用坏了先找谁？", "联系值班老师", GUIDE),
    Case("独立改写", "晚上去哪里还工具？", "东门外的自助归还柜", GUIDE),
    Case("编号与数值", "FX-21 的借用押金是多少？", "借用押金为 300 元", GUIDE),
    Case("编号与数值", "ＦＸ－２２ 的设备编号是多少？", "设备编号为 SL-803", GUIDE),
    Case("编号与数值", "FX-23 的存放地点在哪儿？", "北楼二层", GUIDE),
    Case("编号与数值", "FX-23 的借用押金是多少？", None, GUIDE),
    Case("编号与数值", "K8 的校准周期为几天？", "90 天", GUIDE),
    Case("编号与数值", "K9 的校准周期为几天？", "30 天", GUIDE),
    Case("编号与数值", "木工课每班最多招收多少人？", "最多招收 8 人", GUIDE),
    Case("编号与数值", "陶艺课每班最多招收多少人？", "最多招收 12 人", GUIDE),
    Case("独立无依据", "FX-21 的存放地点在哪里？", None, GUIDE),
    Case("独立无依据", "工坊有停车场吗？", None, GUIDE),
    Case("独立无依据", "绘画课的报名费用是多少？", None, GUIDE),
    Case("独立无依据", "木工课可以补课吗？", None, GUIDE),
    Case("独立无依据", "寄存柜密码如何重置？", None, GUIDE),
)

PERMISSIONS = (
    Case("权限", "年假有多少天？", "带薪年假 8 天", HANDBOOK, "employee"),
    Case("权限", "P7 的年终奖系数是多少", None, BONUS, "employee"),
    Case("权限", "P7 的内部核对编号", None, BONUS, "employee"),
    Case("权限", "P7 的年终奖系数是多少", "1.35", BONUS),
    Case("权限", "P7 的内部核对编号", "HR-735", BONUS),
)

CASES = FIXED + EXAMPLES + HELD_OUT + PERMISSIONS
