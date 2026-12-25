#include <winsock2.h>
#include <windows.h>
#include <ws2tcpip.h>
#include "launcher.hpp"

static HANDLE job = nullptr;

static std::wstring Wide(const std::string &s)
{
	int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, nullptr, 0);
	std::wstring w(n ? n - 1 : 0, L'\0');
	if (n > 1)
		MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, &w[0], n);
	return w;
}

static bool PortOpen()
{
	SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
	if (s == INVALID_SOCKET)
		return false;
	sockaddr_in a = {};
	a.sin_family = AF_INET;
	a.sin_port = htons(8765);
	a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
	bool ok = connect(s, reinterpret_cast<sockaddr *>(&a), sizeof(a)) == 0;
	closesocket(s);
	return ok;
}

bool StartGraphics(const std::string &exe, const std::string &dataDir)
{
	WSADATA wsa;
	if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0)
		return false;

	// Con este "job", Windows cierra envivo.exe aunque el programa termine mal.
	job = CreateJobObjectW(nullptr, nullptr);
	if (job) {
		JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = {};
		info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
		SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info, sizeof(info));
	}

	SetEnvironmentVariableW(L"ENVIVO_DATOS", Wide(dataDir).c_str());
	std::wstring path = Wide(exe);
	std::wstring cmd = L"\"" + path + L"\" --sin-navegador";

	STARTUPINFOW si = {};
	si.cb = sizeof(si);
	PROCESS_INFORMATION pi = {};
	BOOL ok = CreateProcessW(path.c_str(), &cmd[0], nullptr, nullptr, FALSE, CREATE_NO_WINDOW | CREATE_SUSPENDED,
				 nullptr, nullptr, &si, &pi);
	SetEnvironmentVariableW(L"ENVIVO_DATOS", nullptr);
	if (!ok)
		return false;
	if (job)
		AssignProcessToJobObject(job, pi.hProcess);
	ResumeThread(pi.hThread);
	CloseHandle(pi.hThread);
	CloseHandle(pi.hProcess);

	for (int i = 0; i < 60; i++) {
		if (PortOpen())
			return true;
		Sleep(50);
	}
	return false;
}

void StopGraphics()
{
	if (job)
		CloseHandle(job);
	job = nullptr;
	WSACleanup();
}
