import type { Language } from '@/api/types'

/** 各语言的起始模板：切换语言且代码为空（或仍是上一份模板）时自动替换。 */
export const CODE_TEMPLATES: Record<Language, string> = {
  CPP17: `#include <iostream>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    // 在此编写你的代码

    return 0;
}
`,
  C11: `#include <stdio.h>

int main(void) {
    // 在此编写你的代码

    return 0;
}
`,
  PY3: `import sys


def main() -> None:
    data = sys.stdin.read().split()
    # 在此编写你的代码


if __name__ == "__main__":
    main()
`,
  JAVA17: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // 在此编写你的代码
    }
}
`
}
